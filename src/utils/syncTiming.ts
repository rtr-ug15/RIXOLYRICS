import {CaptionSegment, CaptionWord} from '../types/editor';

export function secToMs(sec: number): number {
  if (!Number.isFinite(sec)) return 0;
  return Math.max(0, Math.round(sec * 1000));
}

export function msToSec(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.round(ms) / 1000);
}

export function getWordTimingMs(word: Pick<CaptionWord, 'start' | 'end' | 'startTimeMs' | 'endTimeMs'>): {
  startTimeMs: number;
  endTimeMs: number;
} {
  const startTimeMs =
    typeof word.startTimeMs === 'number' && Number.isFinite(word.startTimeMs)
      ? Math.max(0, Math.round(word.startTimeMs))
      : secToMs(word.start);
  const rawEnd =
    typeof word.endTimeMs === 'number' && Number.isFinite(word.endTimeMs)
      ? Math.round(word.endTimeMs)
      : secToMs(word.end);
  const endTimeMs = Math.max(startTimeMs + 40, rawEnd);
  return {startTimeMs, endTimeMs};
}

export function getSegmentTimingMs(
  seg: Pick<CaptionSegment, 'start' | 'end' | 'startTimeMs' | 'endTimeMs' | 'words'>,
): {startTimeMs: number; endTimeMs: number} {
  if (seg.words && seg.words.length > 0) {
    const first = getWordTimingMs(seg.words[0]);
    const last = getWordTimingMs(seg.words[seg.words.length - 1]);
    return {
      startTimeMs:
        typeof seg.startTimeMs === 'number' && Number.isFinite(seg.startTimeMs)
          ? Math.min(Math.round(seg.startTimeMs), first.startTimeMs)
          : first.startTimeMs,
      endTimeMs:
        typeof seg.endTimeMs === 'number' && Number.isFinite(seg.endTimeMs)
          ? Math.max(Math.round(seg.endTimeMs), last.endTimeMs)
          : last.endTimeMs,
    };
  }
  const startTimeMs =
    typeof seg.startTimeMs === 'number' && Number.isFinite(seg.startTimeMs)
      ? Math.max(0, Math.round(seg.startTimeMs))
      : secToMs(seg.start);
  const rawEnd =
    typeof seg.endTimeMs === 'number' && Number.isFinite(seg.endTimeMs)
      ? Math.round(seg.endTimeMs)
      : secToMs(seg.end);
  return {
    startTimeMs,
    endTimeMs: Math.max(startTimeMs + 80, rawEnd),
  };
}

export function isTimeInRangeMs(
  currentAudioTimeMs: number,
  startTimeMs: number,
  endTimeMs: number,
): boolean {
  return currentAudioTimeMs >= startTimeMs && currentAudioTimeMs <= endTimeMs;
}

/**
 * Ensures every segment and word has synced millisecond (`startTimeMs`/`endTimeMs`)
 * and second (`start`/`end`) fields without cumulative forward drift.
 * If an earlier word overlaps a later word's spoken start, the earlier word's
 * end is trimmed cleanly rather than pushing the later word out of sync.
 */
export function normalizeCaptionTimings(
  segments: CaptionSegment[],
  maxDurationSec?: number,
): CaptionSegment[] {
  const maxMs =
    typeof maxDurationSec === 'number' && maxDurationSec > 0
      ? secToMs(maxDurationSec)
      : Number.POSITIVE_INFINITY;

  const flatWords: Array<{segIdx: number; wordIdx: number; startMs: number; endMs: number}> = [];
  segments.forEach((seg, segIdx) => {
    seg.words.forEach((w, wordIdx) => {
      const {startTimeMs, endTimeMs} = getWordTimingMs(w);
      const clampedStart = Math.min(startTimeMs, Math.max(0, maxMs - 40));
      const clampedEnd = Math.min(maxMs, Math.max(clampedStart + 40, endTimeMs));
      flatWords.push({segIdx, wordIdx, startMs: clampedStart, endMs: clampedEnd});
    });
  });

  // Ensure monotonic order by trimming overlaps backward instead of cascading later words forward
  for (let i = 1; i < flatWords.length; i++) {
    const prev = flatWords[i - 1];
    const curr = flatWords[i];
    if (curr.startMs < prev.startMs) {
      curr.startMs = prev.startMs + 40;
    }
    if (prev.endMs > curr.startMs) {
      prev.endMs = Math.max(prev.startMs + 40, curr.startMs);
      if (curr.startMs < prev.endMs) {
        curr.startMs = prev.endMs;
      }
    }
    if (curr.endMs < curr.startMs + 40) {
      curr.endMs = Math.min(maxMs, curr.startMs + 40);
    }
  }

  let flatCursor = 0;
  const normalized = segments.map((seg) => {
    const nextWords: CaptionWord[] = seg.words.map((w) => {
      const timed = flatWords[flatCursor++];
      const sMs = timed ? timed.startMs : getWordTimingMs(w).startTimeMs;
      const eMs = timed ? timed.endMs : getWordTimingMs(w).endTimeMs;
      return {
        ...w,
        startTimeMs: sMs,
        endTimeMs: eMs,
        start: msToSec(sMs),
        end: msToSec(eMs),
      };
    });

    const segTimes =
      nextWords.length > 0
        ? {
            startTimeMs: nextWords[0].startTimeMs ?? secToMs(nextWords[0].start),
            endTimeMs:
              nextWords[nextWords.length - 1].endTimeMs ??
              secToMs(nextWords[nextWords.length - 1].end),
          }
        : getSegmentTimingMs(seg);

    return {
      ...seg,
      startTimeMs: segTimes.startTimeMs,
      endTimeMs: segTimes.endTimeMs,
      start: msToSec(segTimes.startTimeMs),
      end: msToSec(segTimes.endTimeMs),
      words: nextWords,
    };
  });

  // Give the final spoken/sung line a gentle tail hold without stretching over long instrumental outros
  if (Number.isFinite(maxMs) && maxMs > 0 && normalized.length > 0) {
    const lastIdx = normalized.length - 1;
    const lastSeg = normalized[lastIdx];
    const lastEndMs = lastSeg.endTimeMs ?? secToMs(lastSeg.end);
    if (lastEndMs < maxMs) {
      const gapRemaining = maxMs - lastEndMs;
      const tailHoldEnd =
        gapRemaining <= 900 ? maxMs : Math.min(maxMs, lastEndMs + 650);
      const extendedEndMs = Math.max(
        (lastSeg.startTimeMs ?? secToMs(lastSeg.start)) + 80,
        tailHoldEnd,
      );
      const nextWords = lastSeg.words.map((w, wi) => {
        if (wi !== lastSeg.words.length - 1) return w;
        return {
          ...w,
          endTimeMs: extendedEndMs,
          end: msToSec(extendedEndMs),
        };
      });
      normalized[lastIdx] = {
        ...lastSeg,
        endTimeMs: extendedEndMs,
        end: msToSec(extendedEndMs),
        words: nextWords,
      };
    }
  }

  return normalized;
}

const HINGLISH_SPELLING_FIXES: Record<string, string> = {
  yaat: 'yaad',
  yaade: 'yaadein',
  yaadien: 'yaadein',
  mohammat: 'mohabbat',
  muhammat: 'mohabbat',
  mohabat: 'mohabbat',
  muhabat: 'mohabbat',
  muhabbat: 'mohabbat',
  aihasaas: 'ehsaas',
  aihsas: 'ehsaas',
  ehasaas: 'ehsaas',
  ehsas: 'ehsaas',
  ahsaas: 'ehsaas',
  ahsas: 'ehsaas',
  kemat: 'keemat',
  kimat: 'keemat',
  qimat: 'keemat',
  keemath: 'keemat',
  qemat: 'keemat',
  lazzad: 'lazzat',
  lajat: 'lazzat',
  lazat: 'lazzat',
  khwab: 'khwaab',
  khab: 'khwaab',
  kwaab: 'khwaab',
  jindagi: 'zindagi',
  zindgi: 'zindagi',
  ishk: 'ishq',
  pyar: 'pyaar',
  intezar: 'intezaar',
  intzar: 'intezaar',
  aitbar: 'aitbaar',
  mulakat: 'mulaqaat',
  mulaqat: 'mulaqaat',
  mulakaat: 'mulaqaat',
  khusi: 'khushi',
  kushi: 'khushi',
  dhadkn: 'dhadkan',
  alfaz: 'alfaaz',
  judayi: 'judai',
  tanhayi: 'tanhai',
  bewfa: 'bewafa',
  sakoon: 'sukoon',
  sukun: 'sukoon',
  aasu: 'aansu',
  ansu: 'aansu',
  muskan: 'muskaan',
  tashveer: 'tasveer',
  tasvir: 'tasveer',
  khamosi: 'khamoshi',
  khwaish: 'khwahish',
  sath: 'saath',
  subha: 'subah',
};

export const POETIC_STOP_WORDS = new Set([
  'hai', 'hain', 'hoti', 'hota', 'hote', 'tha', 'thi', 'the', 'hu', 'hoon',
  'ki', 'ka', 'ke', 'ko', 'mein', 'me', 'se', 'ne', 'ek', 'toh', 'to', 'bhi',
  'aur', 'par', 'pe', 'nahi', 'na', 'nahin', 'ye', 'yeh', 'wo', 'woh', 'jo',
  'hi', 'har', 'tarah', 'uski', 'uske', 'uska', 'unke', 'unki', 'unka', 'iski',
  'iske', 'iska', 'pehli', 'pehla', 'pehle', 'mere', 'meri', 'mera', 'tere',
  'teri', 'tera', 'apni', 'apna', 'apne', 'tumhare', 'tumhari', 'tumhara',
  'humare', 'humari', 'humara', 'main', 'mai', 'hum', 'tum', 'aap', 'tu', 'koi',
  'kuch', 'sab', 'kya', 'kyun', 'jab', 'tab', 'ab', 'phir', 'fir', 'bas', 'bina',
  'kar', 'karta', 'karti', 'karte', 'karna', 'hua', 'hui', 'huye', 'raha', 'rahi',
  'rahe', 'gaya', 'gayi', 'gaye', 'lekin', 'magar', 'kyunki', 'jaise', 'waise',
  'wala', 'wali', 'wale', 'yahan', 'wahan', 'jahan', 'tak', 'liye', 'sa', 'si',
  'is', 'am', 'are', 'was', 'were', 'a', 'an', 'of', 'in', 'on', 'for', 'and',
  'or', 'but', 'it', 'my', 'you', 'your', 'this', 'that', 'with', 'from', 'as',
  'at', 'by', 'be', 'do', 'so', 'ya',
]);

export const EMOTIONAL_KEYWORDS = new Set([
  'yaad', 'yaadein', 'mohabbat', 'ehsaas', 'keemat', 'ishq', 'sukoon', 'mulaqaat',
  'dhadkan', 'zindagi', 'khwaab', 'lazzat', 'wafa', 'bewafa', 'judai', 'tanhai',
  'chahat', 'raahat', 'khamoshi', 'dard', 'aansu', 'muskaan', 'junoon', 'dil',
  'rooh', 'saans', 'saansein', 'pyaar', 'nazar', 'nazarein', 'dua', 'qismat',
  'taqdeer', 'waada', 'arzoo', 'tamanna', 'ibadat', 'fariyaad', 'ruswai',
  'intezaar', 'aitbaar', 'tasveer', 'alfaz', 'alfaaz', 'shayari', 'ghazal',
  'dosti', 'mehfil', 'subah', 'shaam', 'raat', 'chaand', 'taare', 'baarish',
  'hawa', 'khushboo', 'rang', 'roshni', 'andhera', 'safar', 'manzil', 'raasta',
  'khushi', 'gham', 'umeed', 'bharosa', 'saath', 'doori', 'nazdeek', 'qareeb',
  'pal', 'lamha', 'lamhe', 'waqt', 'kahaani', 'kahani', 'aankhein', 'chehra',
  'hasi', 'hansi', 'khwaish', 'khwahish', 'jaadu', 'nasha', 'deewana', 'deewani',
  'aasman', 'duniya', 'jahaan', 'fitoor', 'sajda', 'rehm', 'karam', 'shama',
  'parwana', 'sitara', 'sitare', 'love', 'heart', 'dream', 'soul', 'peace',
  'memory', 'memories', 'tears', 'smile', 'forever', 'destiny', 'faith', 'hope',
]);

export function isPoeticStopWord(token: string): boolean {
  const clean = token.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return !clean || clean.length <= 1 || POETIC_STOP_WORDS.has(clean);
}

export function pickEmotionalKeywordIndex(tokens: string[]): number {
  let bestIdx = 0;
  let bestScore = -999;
  tokens.forEach((tok, idx) => {
    const clean = tok.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (!clean) return;
    const isFiller = POETIC_STOP_WORDS.has(clean);
    const isEmotional = EMOTIONAL_KEYWORDS.has(clean);
    const interiorBonus =
      tokens.length >= 3 && idx > 0 && idx < tokens.length - 1 ? 18 : 0;
    const score =
      (isEmotional ? 300 : 0) +
      (isFiller ? -120 : 120) +
      interiorBonus +
      Math.min(clean.length, 14) * 3;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

function applySpellingFixpreservingCase(token: string): string {
  const match = token.match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/);
  if (!match) return token;
  const [, prefix, core, suffix] = match;
  const replacement = HINGLISH_SPELLING_FIXES[core.toLowerCase()];
  if (!replacement) return token;

  let shaped = replacement;
  if (core === core.toUpperCase() && core.length > 1) {
    shaped = replacement.toUpperCase();
  } else if (core[0] === core[0].toUpperCase()) {
    shaped = replacement[0].toUpperCase() + replacement.slice(1);
  }
  return `${prefix}${shaped}${suffix}`;
}

function normWordKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .trim();
}

/**
 * Cleans ASR output:
 * 1. Fixes common Hindi/Urdu Roman spelling glitches (e.g., "yaat" -> "yaad", "MOHAMMAT" -> "MOHABBAT", "AIHASAAS" -> "EHSAAS").
 * 2. Removes stuck consecutive duplicate words ("hai hai") and consecutive repeated 2-3 word
 *    loops ("hoti hai hoti hai"), extending the kept word's end time so audio sync stays smooth.
 * 3. Ensures strictly 1 main emotional keyword per poetic phrase (ignoring stop-words).
 */
export function cleanTranscriptionSegments(
  segments: CaptionSegment[],
): CaptionSegment[] {
  if (!Array.isArray(segments) || segments.length === 0) return [];

  // Flatten words with their owning segment index so phrase loops spanning scene borders are caught too
  interface FlatEntry {
    segIdx: number;
    word: CaptionWord;
    key: string;
  }

  const fixedSegs = segments.map((seg) => ({
    ...seg,
    words: (seg.words || []).map((w) => ({
      ...w,
      hinglishWord: applySpellingFixpreservingCase(w.hinglishWord || ''),
    })),
  }));

  const flat: FlatEntry[] = [];
  fixedSegs.forEach((seg, segIdx) => {
    seg.words.forEach((w) => {
      const key = normWordKey(w.hinglishWord || w.devanagariWord || '');
      if (!key && !w.hinglishWord && !w.devanagariWord) return;
      flat.push({segIdx, word: w, key});
    });
  });

  // Pass 1: Collapse only tight micro-stutter single-word echoes, preserving genuine sung repeats
  const pass1: FlatEntry[] = [];
  for (const entry of flat) {
    const prev = pass1[pass1.length - 1];
    if (prev && entry.key && entry.key === prev.key) {
      const prevTimes = getWordTimingMs(prev.word);
      const currTimes = getWordTimingMs(entry.word);
      const gapMs = currTimes.startTimeMs - prevTimes.endTimeMs;
      const currSpanMs = currTimes.endTimeMs - currTimes.startTimeMs;
      if (gapMs < 100 && currSpanMs < 380) {
        const mergedEnd = Math.max(prevTimes.endTimeMs, currTimes.endTimeMs);
        prev.word = {
          ...prev.word,
          endTimeMs: mergedEnd,
          end: msToSec(mergedEnd),
          isKeyword: prev.word.isKeyword || entry.word.isKeyword,
        };
        continue;
      }
    }
    pass1.push(entry);
  }

  // Pass 2: Collapse only tight ASR phrase-loop echoes (<110ms gap), preserving repeated chorus lines
  const pass2: FlatEntry[] = [];
  let i = 0;
  while (i < pass1.length) {
    let skipped = false;
    for (const phraseLen of [3, 2]) {
      if (pass2.length >= phraseLen && i + phraseLen <= pass1.length) {
        let allMatch = true;
        for (let k = 0; k < phraseLen; k++) {
          const prevKey = pass2[pass2.length - phraseLen + k].key;
          const nextKey = pass1[i + k].key;
          if (!prevKey || prevKey !== nextKey) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          const keptLast = pass2[pass2.length - 1];
          const echoFirst = pass1[i];
          const echoLast = pass1[i + phraseLen - 1];
          const gapMs =
            getWordTimingMs(echoFirst.word).startTimeMs -
            getWordTimingMs(keptLast.word).endTimeMs;
          const echoSpanMs =
            getWordTimingMs(echoLast.word).endTimeMs -
            getWordTimingMs(echoFirst.word).startTimeMs;
          if (gapMs < 110 && echoSpanMs < phraseLen * 340) {
            const mergedEnd = Math.max(
              getWordTimingMs(keptLast.word).endTimeMs,
              getWordTimingMs(echoLast.word).endTimeMs,
            );
            keptLast.word = {
              ...keptLast.word,
              endTimeMs: mergedEnd,
              end: msToSec(mergedEnd),
            };
            i += phraseLen;
            skipped = true;
            break;
          }
        }
      }
    }
    if (!skipped) {
      pass2.push(pass1[i]);
      i += 1;
    }
  }

  // Regroup back into original scenes, dropping any scene whose words were all duplicates
  const grouped = new Map<number, CaptionWord[]>();
  for (const item of pass2) {
    const arr = grouped.get(item.segIdx) || [];
    arr.push(item.word);
    grouped.set(item.segIdx, arr);
  }

  const cleanedSegments: CaptionSegment[] = [];
  fixedSegs.forEach((seg, segIdx) => {
    const words = grouped.get(segIdx);
    if (!words || words.length === 0) return;
    const firstMs = getWordTimingMs(words[0]).startTimeMs;
    const lastMs = getWordTimingMs(words[words.length - 1]).endTimeMs;
    const validKeyIndices = words
      .map((w, wi) => (w.isKeyword && !isPoeticStopWord(w.hinglishWord) ? wi : -1))
      .filter((wi) => wi >= 0);
    const chosenKeyIdx =
      validKeyIndices.length === 1
        ? validKeyIndices[0]
        : pickEmotionalKeywordIndex(words.map((w) => w.hinglishWord));
    const singleKeywordWords = words.map((w, wi) => ({
      ...w,
      isKeyword: wi === chosenKeyIdx,
      sizeMultiplier:
        wi === chosenKeyIdx
          ? Math.max(3.8, w.sizeMultiplier >= 2.45 ? w.sizeMultiplier : 3.8)
          : 2.0,
    }));
    cleanedSegments.push({
      ...seg,
      startTimeMs: firstMs,
      endTimeMs: lastMs,
      start: msToSec(firstMs),
      end: msToSec(lastMs),
      hinglishText: singleKeywordWords.map((w) => w.hinglishWord).join(' '),
      devanagariText: singleKeywordWords.map((w) => w.devanagariWord).join(' '),
      words: singleKeywordWords,
    });
  });

  return cleanedSegments;
}


function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], {type: 'audio/wav'});
}

export interface SpeechActivityWindow {
  startMs: number;
  endMs: number;
}

const waveformCache = new Map<string, number[]>();

export function computePeaksFromBuffer(
  decoded: AudioBuffer,
  barCount = 140,
): number[] {
  const channels = decoded.numberOfChannels;
  const len = decoded.length;
  if (len === 0 || barCount <= 0) {
    return Array.from({length: Math.max(1, barCount)}, () => 0.15);
  }
  const ch0 = decoded.getChannelData(0);
  const ch1 = channels > 1 ? decoded.getChannelData(1) : null;
  const blockSize = Math.max(1, Math.floor(len / barCount));
  const raw: number[] = [];
  let maxVal = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(len, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let sumSq = 0;
    let peak = 0;
    let count = 0;
    for (let j = start; j < end; j += step) {
      const s = ch1 ? (Math.abs(ch0[j]) + Math.abs(ch1[j])) * 0.5 : Math.abs(ch0[j]);
      sumSq += s * s;
      if (s > peak) peak = s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const blended = rms * 0.65 + peak * 0.35;
    if (blended > maxVal) maxVal = blended;
    raw.push(blended);
  }

  return raw.map((v) => {
    const norm = Math.pow(Math.min(1, v / maxVal), 0.78);
    return Number(Math.max(0.08, Math.min(1, norm)).toFixed(3));
  });
}

export function computeBeatsFromBuffer(decoded: AudioBuffer): number[] {
  const ch = decoded.getChannelData(0);
  const sr = decoded.sampleRate;
  const hopSec = 0.05;
  const hopSamples = Math.max(1, Math.floor(sr * hopSec));

  const energies: number[] = [];
  for (let i = 0; i + hopSamples < ch.length; i += hopSamples) {
    let sum = 0;
    for (let j = 0; j < hopSamples; j += 2) {
      sum += ch[i + j] * ch[i + j];
    }
    energies.push(Math.sqrt(sum / Math.max(1, Math.ceil(hopSamples / 2))));
  }

  const avg =
    energies.reduce((acc, v) => acc + v, 0) / Math.max(1, energies.length);
  const threshold = avg * 1.42;
  const markers: number[] = [];
  let lastBeat = -0.35;

  for (let i = 1; i < energies.length - 1; i++) {
    const t = i * hopSec;
    if (
      energies[i] > threshold &&
      energies[i] > energies[i - 1] &&
      energies[i] >= energies[i + 1] &&
      t - lastBeat >= 0.38
    ) {
      markers.push(Number(t.toFixed(2)));
      lastBeat = t;
    }
  }
  return markers.slice(0, 80);
}

export function detectSpeechEnvelopeFromSamples(
  mono: Float32Array,
  sampleRate: number,
  durationSec: number,
): {
  speechStartSec: number;
  speechEndSec: number;
  activeSegments: SpeechActivityWindow[];
} {
  const win = Math.max(1, Math.floor(sampleRate * 0.05));
  const rmsList: number[] = [];
  let maxRms = 0;
  for (let i = 0; i + win <= mono.length; i += win) {
    let sq = 0;
    for (let j = 0; j < win; j++) sq += mono[i + j] * mono[i + j];
    const rms = Math.sqrt(sq / win);
    rmsList.push(rms);
    if (rms > maxRms) maxRms = rms;
  }

  const speechThresh = Math.max(0.012, maxRms * 0.14);
  let speechStartSec = 0;
  let speechEndSec = durationSec;
  const firstIdx = rmsList.findIndex((r) => r >= speechThresh);
  if (firstIdx >= 0) speechStartSec = Number((firstIdx * 0.05).toFixed(2));
  for (let k = rmsList.length - 1; k >= 0; k--) {
    if (rmsList[k] >= speechThresh) {
      speechEndSec = Number(Math.min(durationSec, (k + 1) * 0.05 + 0.15).toFixed(2));
      break;
    }
  }

  // Group contiguous active 50ms energy windows (bridging <= 200ms pauses)
  const activeSegments: SpeechActivityWindow[] = [];
  let segStartIdx = -1;
  let silentCount = 0;

  for (let i = 0; i < rmsList.length; i++) {
    const active = rmsList[i] >= speechThresh;
    if (active) {
      if (segStartIdx === -1) segStartIdx = i;
      silentCount = 0;
    } else if (segStartIdx !== -1) {
      silentCount++;
      if (silentCount >= 4) {
        const endIdx = i - silentCount + 1;
        const startMs = Math.round(segStartIdx * 50);
        const endMs = Math.min(
          Math.round(durationSec * 1000),
          Math.max(startMs + 80, Math.round(endIdx * 50)),
        );
        activeSegments.push({startMs, endMs});
        segStartIdx = -1;
        silentCount = 0;
      }
    }
  }
  if (segStartIdx !== -1) {
    const startMs = Math.round(segStartIdx * 50);
    const endMs = Math.min(
      Math.round(durationSec * 1000),
      Math.max(startMs + 80, Math.round(rmsList.length * 50)),
    );
    activeSegments.push({startMs, endMs});
  }

  return {
    speechStartSec,
    speechEndSec,
    activeSegments: activeSegments.slice(0, 60),
  };
}

export function inferAudioMimeType(fileName = '', rawMime = ''): string {
  const cleanMime = (rawMime || '').split(';')[0].trim().toLowerCase();
  const alias: Record<string, string> = {
    'audio/mp3': 'audio/mpeg',
    'audio/x-mpeg': 'audio/mpeg',
    'audio/mpeg': 'audio/mpeg',
    'audio/wave': 'audio/wav',
    'audio/x-wav': 'audio/wav',
    'audio/wav': 'audio/wav',
    'audio/x-m4a': 'audio/mp4',
    'audio/m4a': 'audio/mp4',
    'audio/mp4': 'audio/mp4',
    'audio/x-aac': 'audio/aac',
    'audio/aac': 'audio/aac',
    'audio/vorbis': 'audio/ogg',
    'application/ogg': 'audio/ogg',
    'audio/ogg': 'audio/ogg',
    'audio/opus': 'audio/ogg',
    'audio/x-flac': 'audio/flac',
    'audio/flac': 'audio/flac',
    'audio/webm': 'audio/webm',
    'audio/amr': 'audio/amr',
    'audio/aiff': 'audio/aiff',
  };
  if (cleanMime && alias[cleanMime]) return alias[cleanMime];

  const ext = (fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '').trim();
  const extMap: Record<string, string> = {
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    flac: 'audio/flac',
    weba: 'audio/webm',
    webm: 'audio/webm',
    amr: 'audio/amr',
    aiff: 'audio/aiff',
    aif: 'audio/aiff',
    wma: 'audio/x-ms-wma',
  };
  if (ext && extMap[ext]) return extMap[ext];
  if (cleanMime.startsWith('audio/')) return cleanMime;
  return 'application/octet-stream';
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function probeAudioFile(
  file: File,
  sourceUrl: string,
): Promise<{
  duration: number;
  beatMarkers: number[];
  waveformPeaks: number[];
  speechStartSec: number;
}> {
  if (!file || file.size === 0) {
    throw new Error(
      'This audio file is empty (0 bytes). Please choose a valid MP3, WAV, M4A, AAC, OGG, or FLAC file.',
    );
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;

  const buffer = await file.arrayBuffer();
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('Could not read audio data. The file appears to be empty.');
  }

  const ctx = AudioCtx ? new AudioCtx() : null;

  try {
    if (!ctx) throw new Error('AudioContext unavailable');
    const decoded = await withTimeout(
      ctx.decodeAudioData(buffer.slice(0)),
      8000,
      'Audio decoding',
    );
    if (!decoded || decoded.length === 0 || !Number.isFinite(decoded.duration) || decoded.duration <= 0) {
      throw new Error('Decoded audio has no playable samples.');
    }
    const duration = Number(decoded.duration.toFixed(2));
    const waveformPeaks = computePeaksFromBuffer(decoded, 140);
    const beatMarkers = computeBeatsFromBuffer(decoded);
    const ch0 = decoded.getChannelData(0);
    const env = detectSpeechEnvelopeFromSamples(
      ch0,
      decoded.sampleRate,
      duration,
    );
    waveformCache.set(sourceUrl, waveformPeaks);
    return {
      duration,
      beatMarkers,
      waveformPeaks,
      speechStartSec: env.speechStartSec,
    };
  } catch {
    // Fallback to HTMLAudioElement metadata probe with timeout in case browser plays codec natively
    const metaDuration = await new Promise<number | null>((resolve) => {
      const a = new Audio();
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 4500);
      a.preload = 'metadata';
      a.onloadedmetadata = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(
          Number.isFinite(a.duration) && a.duration > 0
            ? Number(a.duration.toFixed(2))
            : null,
        );
      };
      a.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(null);
      };
      a.src = sourceUrl;
      a.load();
    });

    // Even if the browser cannot natively decode codecs like FLAC/AMR/certain AAC,
    // allow upload so the raw audio buffer streams directly to Deepgram.
    const safeDuration = metaDuration ?? 30;
    const fallbackPeaks = generateProceduralWaveformPeaks(
      140,
      [0.5, 1.5, 2.5, 3.5, 4.5],
      safeDuration,
    );
    waveformCache.set(sourceUrl, fallbackPeaks);
    return {
      duration: safeDuration,
      beatMarkers: [],
      waveformPeaks: fallbackPeaks,
      speechStartSec: 0,
    };
  } finally {
    await ctx?.close().catch(() => {});
  }
}

export function generateProceduralWaveformPeaks(
  barCount = 140,
  beatMarkers: number[] = [],
  durationSec = 12,
  seedStr = 'kinecutter',
): number[] {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const dur = Math.max(1, durationSec);
  const bars: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const t = (i / Math.max(1, barCount - 1)) * dur;
    const wave1 = Math.abs(Math.sin(t * 2.4 + (seed % 7)));
    const wave2 = Math.abs(Math.cos(t * 5.7 + i * 0.19));
    let beatBoost = 0;
    for (const b of beatMarkers) {
      const dist = Math.abs(t - b);
      if (dist < 0.22) {
        beatBoost = Math.max(beatBoost, (1 - dist / 0.22) * 0.48);
      }
    }
    const edgeTaper =
      i < 4 ? 0.45 + i * 0.12 : i > barCount - 5 ? 0.45 + (barCount - 1 - i) * 0.12 : 1;
    const val = Math.min(1, (0.2 + wave1 * 0.36 + wave2 * 0.22 + beatBoost) * edgeTaper);
    bars.push(Number(Math.max(0.1, val).toFixed(3)));
  }
  return bars;
}

export async function extractWaveformPeaksFromUrl(
  sourceUrl: string | null,
  barCount = 140,
  beatMarkers: number[] = [],
  durationSec = 12,
): Promise<number[]> {
  if (!sourceUrl || sourceUrl.startsWith('procedural://')) {
    return generateProceduralWaveformPeaks(
      barCount,
      beatMarkers,
      durationSec,
      sourceUrl || 'sample',
    );
  }

  const cached = waveformCache.get(sourceUrl);
  if (cached && cached.length === barCount) return cached;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const res = await fetch(sourceUrl);
    const buf = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buf);
    const peaks = computePeaksFromBuffer(decoded, barCount);
    waveformCache.set(sourceUrl, peaks);
    return peaks;
  } catch {
    return generateProceduralWaveformPeaks(barCount, beatMarkers, durationSec, sourceUrl);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function extractAudioForAI(
  sourceUrl: string,
  fileName = '',
  durationHintSec = 30,
): Promise<{
  audioBlob: Blob;
  mimeType: string;
  durationSec: number;
  speechStartSec: number;
  speechEndSec: number;
  activeSegments: SpeechActivityWindow[];
  timings: {
    fetchMs: number;
    decodeMs: number;
    encodeMs: number;
  };
}> {
  if (sourceUrl.startsWith('procedural://')) {
    throw new Error(
      'Built-in sample uses procedural visuals. Upload an audio or video file to run AI transcription.',
    );
  }

  const fetchStart = performance.now();
  const res = await withTimeout(fetch(sourceUrl), 10000, 'Reading local media');
  const rawBlob = await res.blob();
  const arrayBuffer = await rawBlob.arrayBuffer();
  const fetchMs = Math.round(performance.now() - fetchStart);
  const inferredMime = inferAudioMimeType(fileName, rawBlob.type);

  const safeFallbackResult = (decodeMs: number) => {
    const safeDur = Math.max(1, durationHintSec || 30);
    return {
      audioBlob: new Blob([arrayBuffer], {type: inferredMime}),
      mimeType: inferredMime,
      durationSec: safeDur,
      speechStartSec: 0,
      speechEndSec: safeDur,
      activeSegments: [],
      timings: {fetchMs, decodeMs, encodeMs: 0},
    };
  };

  // Fast-path for compact audio files (<= 4MB, e.g. 600KB MP3/M4A/WAV):
  // Never block on OfflineAudioContext (which can hang on mobile browsers) when we already have raw audio!
  const isCompactRawAudio =
    inferredMime.startsWith('audio/') &&
    inferredMime !== 'application/octet-stream' &&
    arrayBuffer.byteLength <= 4 * 1024 * 1024;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;

  if (!AudioCtx) {
    return safeFallbackResult(0);
  }

  const ctx = new AudioCtx();

  try {
    const decodeStart = performance.now();
    let decoded: AudioBuffer | null = null;
    try {
      decoded = await withTimeout(
        ctx.decodeAudioData(arrayBuffer.slice(0)),
        isCompactRawAudio ? 3500 : 8000,
        'Audio decode',
      );
    } catch {
      decoded = null;
    }
    const decodeMs = Math.round(performance.now() - decodeStart);

    // If browser cannot decode (or timed out), stream the raw audio directly to the server.
    if (!decoded) {
      return safeFallbackResult(decodeMs);
    }

    const maxDuration = Math.min(decoded.duration, 180);

    // Fast-path for compact audio files: compute speech envelope directly from channel 0 without OfflineAudioContext!
    if (isCompactRawAudio && decoded.duration <= 180) {
      const ch0 = decoded.getChannelData(0);
      const {speechStartSec, speechEndSec, activeSegments} =
        detectSpeechEnvelopeFromSamples(ch0, decoded.sampleRate, maxDuration);
      const uploadBlob = new Blob([arrayBuffer], {type: inferredMime});
      console.info(
        `[timing] Audio prep (fast raw): fetch=${fetchMs}ms | decode=${decodeMs}ms | mime=${inferredMime} | size=${(uploadBlob.size / 1024).toFixed(1)}KB`,
      );
      return {
        audioBlob: uploadBlob,
        mimeType: inferredMime,
        durationSec: maxDuration,
        speechStartSec,
        speechEndSec,
        activeSegments,
        timings: {fetchMs, decodeMs, encodeMs: 0},
      };
    }

    const encodeStart = performance.now();
    const targetRate = 16000;
    const frameCount = Math.max(1, Math.floor(maxDuration * targetRate));
    let mono: Float32Array;
    let offlineSampleRate = targetRate;
    try {
      const offline = new OfflineAudioContext(1, frameCount, targetRate);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await withTimeout(
        offline.startRendering(),
        10000,
        'Audio resampling',
      );
      mono = rendered.getChannelData(0);
    } catch {
      // If OfflineAudioContext hangs/fails on mobile, fall back to direct channel samples & raw audio
      mono = decoded.getChannelData(0);
      offlineSampleRate = decoded.sampleRate;
      if (inferredMime.startsWith('audio/') && arrayBuffer.byteLength <= 15 * 1024 * 1024) {
        const env = detectSpeechEnvelopeFromSamples(mono, offlineSampleRate, maxDuration);
        return {
          audioBlob: new Blob([arrayBuffer], {type: inferredMime}),
          mimeType: inferredMime,
          durationSec: maxDuration,
          speechStartSec: env.speechStartSec,
          speechEndSec: env.speechEndSec,
          activeSegments: env.activeSegments,
          timings: {fetchMs, decodeMs, encodeMs: 0},
        };
      }
    }

    const {speechStartSec, speechEndSec, activeSegments} =
      detectSpeechEnvelopeFromSamples(mono, offlineSampleRate, maxDuration);

    // Prefer passing raw uploaded file directly when already audio/* and <= 4MB (or <= 20MB outside serverless)
    const isRawMusicUpload =
      inferredMime.startsWith('audio/') &&
      inferredMime !== 'application/octet-stream' &&
      arrayBuffer.byteLength <= 4 * 1024 * 1024 &&
      decoded.duration <= 180;

    let uploadBlob = isRawMusicUpload
      ? new Blob([arrayBuffer], {type: inferredMime})
      : encodeMonoWav(mono, offlineSampleRate);
    let uploadMime = isRawMusicUpload ? inferredMime : 'audio/wav';

    // Keep encoded WAV compact if original raw audio is much smaller and fits under 4.1MB
    if (
      !isRawMusicUpload &&
      inferredMime.startsWith('audio/') &&
      uploadBlob.size > arrayBuffer.byteLength &&
      arrayBuffer.byteLength <= 4.1 * 1024 * 1024
    ) {
      uploadBlob = new Blob([arrayBuffer], {type: inferredMime});
      uploadMime = inferredMime;
    }

    // Ensure WAV stays under 4.1MB for serverless upload limits using anti-aliased box-average downsampling
    if (uploadMime === 'audio/wav' && uploadBlob.size > 4.1 * 1024 * 1024 && mono.length > 16000) {
      const targetMaxSamples = Math.floor((4.05 * 1024 * 1024 - 44) / 2);
      const stride = Math.max(2, Math.ceil(mono.length / targetMaxSamples));
      const outLen = Math.floor(mono.length / stride);
      const decimated = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const base = i * stride;
        let acc = 0;
        for (let j = 0; j < stride; j++) {
          acc += mono[base + j];
        }
        decimated[i] = acc / stride;
      }
      const decimatedRate = Math.max(6000, Math.round(offlineSampleRate / stride));
      uploadBlob = encodeMonoWav(decimated, decimatedRate);
    }

    const encodeMs = Math.round(performance.now() - encodeStart);

    console.info(
      `[timing] Audio prep: fetch=${fetchMs}ms | decode=${decodeMs}ms | encode=${encodeMs}ms | mode=${uploadMime === inferredMime ? 'raw' : 'wav16k'} | mime=${uploadMime} | size=${(uploadBlob.size / 1024).toFixed(1)}KB`,
    );

    return {
      audioBlob: uploadBlob,
      mimeType: uploadMime,
      durationSec: maxDuration,
      speechStartSec,
      speechEndSec,
      activeSegments,
      timings: {fetchMs, decodeMs, encodeMs},
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function detectBeatMarkersFromUrl(
  sourceUrl: string,
): Promise<number[]> {
  if (sourceUrl.startsWith('procedural://')) {
    return [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5];
  }

  const res = await fetch(sourceUrl);
  const buf = await res.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(buf);
    } catch {
      return [];
    }
    return computeBeatsFromBuffer(decoded);
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Generates an instant royalty-free procedural beat loop (12 seconds WAV)
 * so creators can test BGM mixing, fades, and beat sync immediately.
 */
export async function createBuiltInBgmWavUrl(
  vibe: 'lofi' | 'hype' | 'shayari',
): Promise<{url: string; duration: number; name: string}> {
  const sampleRate = 22050;
  const duration = 12;
  const totalSamples = sampleRate * duration;
  const samples = new Float32Array(totalSamples);

  const bpm = vibe === 'hype' ? 124 : vibe === 'lofi' ? 86 : 72;
  const beatSec = 60 / bpm;

  const chords =
    vibe === 'shayari'
      ? [
          [220, 261.63, 329.63],
          [196, 246.94, 293.66],
          [174.61, 220, 261.63],
          [164.81, 196, 246.94],
        ]
      : vibe === 'lofi'
        ? [
            [261.63, 329.63, 392.0],
            [220.0, 261.63, 329.63],
            [174.61, 220.0, 261.63],
            [196.0, 246.94, 293.66],
          ]
        : [
            [130.81, 196.0, 261.63],
            [146.83, 220.0, 293.66],
            [164.81, 246.94, 329.63],
            [146.83, 220.0, 293.66],
          ];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatPos = (t % beatSec) / beatSec;
    const chordIdx = Math.floor(t / (beatSec * 4)) % chords.length;
    const chord = chords[chordIdx];

    // Warm pad
    let pad = 0;
    for (const freq of chord) {
      pad += Math.sin(2 * Math.PI * freq * t) * 0.08;
    }

    // Soft kick on beat
    const kickEnv = Math.exp(-beatPos * (vibe === 'hype' ? 10 : 7));
    const kickFreq = 110 * Math.exp(-beatPos * 6) + 42;
    const kick =
      Math.sin(2 * Math.PI * kickFreq * (t % beatSec)) *
      kickEnv *
      (vibe === 'shayari' ? 0.14 : 0.28);

    // Subtle hi-hat / texture on off-beat
    const hatEnv = beatPos > 0.48 ? Math.exp(-(beatPos - 0.5) * 35) : 0;
    const noise = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const hat = noise * hatEnv * (vibe === 'hype' ? 0.09 : 0.035);

    samples[i] = Math.max(-0.9, Math.min(0.9, pad + kick + hat));
  }

  const blob = encodeMonoWav(samples, sampleRate);
  const labelMap = {
    lofi: 'Lo-Fi Chill Creator Beat (86 BPM)',
    hype: 'Hype Reels Bass Groove (124 BPM)',
    shayari: 'Midnight Acoustic Pad (72 BPM)',
  };
  return {
    url: URL.createObjectURL(blob),
    duration,
    name: labelMap[vibe],
  };
}

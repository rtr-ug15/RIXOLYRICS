import type {IncomingMessage, ServerResponse} from 'node:http';
import {GoogleGenAI} from '@google/genai';


function getServerApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function getDeepgramApiKey(): string {
  return (process.env.DEEPGRAM_API_KEY || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^(Token|Bearer)\s+/i, '')
    .trim();
}

// Fallback automatically to Gemini (gemini-3.5-flash-lite) if Deepgram misses vocals in music-heavy tracks
const ENABLE_GEMINI_AUDIO_FALLBACK = true;

function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getServerApiKey(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {'User-Agent': 'aistudio-build'},
      timeout: 35000,
      retryOptions: {
        attempts: 1,
        httpStatusCodes: [],
      },
    },
  });
}

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
function getAudioAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getServerApiKey(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {'User-Agent': 'aistudio-build'},
      timeout: 35000,
      retryOptions: {
        attempts: 1,
        httpStatusCodes: [],
      },
    },
  });
}

const NO_RETRY_REQUEST_OPTS = {
  timeout_ms: 35000,
  retries: {strategy: 'none' as const},
  retry_codes: [] as string[],
};

interface TranscribeBody {
  audioBase64?: string;
  mimeType?: string;
  language?: string;
  autoEmoji?: boolean;
  durationSec?: number;
  speechStartSec?: number;
  speechEndSec?: number;
  activeSegments?: Array<{startMs: number; endMs: number}>;
  wordsPerScene?: number;
}

interface TransliterateBody {
  lines?: Array<{id: string; text: string}>;
  targetScript?: 'devanagari' | 'hinglish';
}

interface TtsBody {
  text?: string;
  voice?: string;
  language?: string;
  style?: string;
}

interface ParsedGeminiError {
  status: number;
  code: string;
  message: string;
}

function extractGeminiError(err: unknown, fallbackMessage: string): ParsedGeminiError {
  const errObj = err as {
    status?: number;
    statusCode?: number;
    body?: string;
    message?: string;
  };

  let status = Number(errObj?.statusCode || errObj?.status || 502);
  let code = 'GEMINI_API_ERROR';
  let detailMessage = '';

  if (typeof errObj?.body === 'string' && errObj.body.trim()) {
    try {
      const parsed = JSON.parse(errObj.body);
      const first = Array.isArray(parsed) ? parsed[0] : parsed;
      const rpcErr = first?.error || first;
      if (rpcErr?.code) status = Number(rpcErr.code) || status;
      if (typeof rpcErr?.message === 'string') {
        detailMessage = rpcErr.message;
      }
      const details = Array.isArray(rpcErr?.details) ? rpcErr.details : [];
      for (const d of details) {
        if (typeof d?.reason === 'string') {
          code = d.reason;
          break;
        }
      }
    } catch {
      // Ignore JSON parse errors on non-JSON body
    }
  }

  const rawMsg = detailMessage || errObj?.message || fallbackMessage;
  const lowerMsg = rawMsg.toLowerCase();

  if (
    status === 401 ||
    code === 'API_KEY_INVALID' ||
    rawMsg.includes('API_KEY_INVALID') ||
    lowerMsg.includes('api key not valid') ||
    lowerMsg.includes('invalid api key') ||
    lowerMsg.includes('unauthenticated')
  ) {
    return {
      status: status === 401 ? 401 : 400,
      code: 'API_KEY_INVALID',
      message:
        'Gemini API key is missing or invalid (401/400). Please check GEMINI_API_KEY in Settings > Secrets and retry.',
    };
  }

  if (status === 403 || code === 'PERMISSION_DENIED' || lowerMsg.includes('permission denied')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message:
        'Gemini API permission denied (403). Please verify your API key in Settings > Secrets.',
    };
  }

  if (
    status === 429 ||
    code === 'RESOURCE_EXHAUSTED' ||
    lowerMsg.includes('resource_exhausted') ||
    lowerMsg.includes('quota') ||
    lowerMsg.includes('rate limit')
  ) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        detailMessage ||
        'Gemini API rate limit or quota reached (429). Please wait a moment and retry, or switch to a billed key in Settings > Secrets.',
    };
  }

  if (status === 404) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: detailMessage || 'Requested Gemini model endpoint was not found (404).',
    };
  }

  if (
    lowerMsg.includes('timeout') ||
    lowerMsg.includes('aborted') ||
    errObj?.statusCode === 504
  ) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'Request timed out waiting for Gemini response. Please try a shorter clip or retry.',
    };
  }

  const sanitized = rawMsg.includes('httpMeta') ? fallbackMessage : rawMsg;
  return {
    status: status >= 400 && status < 600 ? status : 502,
    code,
    message: sanitized,
  };
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '{}';
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const errObj = err as {statusCode?: number; status?: number};
      const code = Number(errObj?.statusCode || errObj?.status || 0);
      // Never retry auth (400/401/403), not-found (404), or rate-limit/quota (429) errors
      if (attempt < maxAttempts && code >= 502 && code <= 504) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

const TRANSCRIBE_SCHEMA = {
  type: 'object',
  properties: {
    detectedLanguage: {
      type: 'string',
      description: 'Detected language name.',
    },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          startTimeMs: {type: 'integer'},
          endTimeMs: {type: 'integer'},
          devanagariText: {type: 'string'},
          hinglishText: {type: 'string'},
          suggestedEmoji: {type: 'string'},
          words: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                devanagariWord: {type: 'string'},
                hinglishWord: {type: 'string'},
                startTimeMs: {type: 'integer'},
                endTimeMs: {type: 'integer'},
                isKeyword: {type: 'boolean'},
                emoji: {type: 'string'},
              },
              required: [
                'devanagariWord',
                'hinglishWord',
                'startTimeMs',
                'endTimeMs',
                'isKeyword',
              ],
            },
          },
        },
        required: [
          'startTimeMs',
          'endTimeMs',
          'devanagariText',
          'hinglishText',
          'words',
        ],
      },
    },
  },
  required: ['detectedLanguage', 'segments'],
};

const ENRICH_SEGMENTS_SCHEMA = {
  type: 'object',
  properties: {
    detectedLanguage: {type: 'string'},
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sceneIndex: {type: 'integer'},
          devanagariText: {type: 'string'},
          hinglishText: {type: 'string'},
          suggestedEmoji: {type: 'string'},
          words: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                wordIndex: {type: 'integer'},
                devanagariWord: {type: 'string'},
                hinglishWord: {type: 'string'},
                isKeyword: {type: 'boolean'},
                emoji: {type: 'string'},
              },
              required: ['wordIndex', 'devanagariWord', 'hinglishWord', 'isKeyword'],
            },
          },
        },
        required: ['sceneIndex', 'devanagariText', 'hinglishText', 'words'],
      },
    },
  },
  required: ['scenes'],
};

const TRANSLITERATE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: {type: 'string'},
          devanagariText: {type: 'string'},
          hinglishText: {type: 'string'},
          suggestedEmoji: {type: 'string'},
          keywords: {
            type: 'array',
            items: {type: 'string'},
          },
        },
        required: [
          'id',
          'devanagariText',
          'hinglishText',
          'suggestedEmoji',
          'keywords',
        ],
      },
    },
  },
  required: ['items'],
};

const FILLER_WORDS = new Set([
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
  'at', 'by', 'be', 'do', 'so', 'to', 'me',
]);

const EMOTIONAL_KEYWORDS = new Set([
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
  raat: 'raat',
  subha: 'subah',
};

const POETIC_KEYWORDS_BOOST: Array<[string, number]> = [
  ['yaad', 2],
  ['yaadein', 2],
  ['mohabbat', 2],
  ['ehsaas', 2],
  ['keemat', 2],
  ['ishq', 2],
  ['sukoon', 2],
  ['mulaqaat', 2],
  ['lazzat', 2],
  ['dhadkan', 2],
  ['zindagi', 2],
  ['khwaab', 2],
  ['tasveer', 2],
  ['intezaar', 2],
  ['aitbaar', 2],
  ['wafa', 2],
  ['bewafa', 2],
  ['judai', 2],
  ['tanhai', 2],
  ['chahat', 2],
  ['raahat', 2],
  ['khamoshi', 2],
  ['aansu', 2],
  ['muskaan', 2],
  ['junoon', 2],
  ['pyaar', 2],
  ['shayari', 2],
  ['alfaaz', 2],
  ['dil', 1.5],
  ['rooh', 1.5],
  ['dard', 1.5],
  ['dua', 1.5],
  ['saath', 1.5],
];

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const DEVANAGARI_WORD_OVERRIDES: Record<string, string> = {
  'याद': 'yaad',
  'यादें': 'yaadein',
  'मोहब्बत': 'mohabbat',
  'मुहब्बत': 'mohabbat',
  'एहसास': 'ehsaas',
  'अहसास': 'ehsaas',
  'कीमत': 'keemat',
  'क़ीमत': 'keemat',
  'इश्क': 'ishq',
  'इश्क़': 'ishq',
  'सुकून': 'sukoon',
  'मुलाकात': 'mulaqaat',
  'मुलाक़ात': 'mulaqaat',
  'लज़्ज़त': 'lazzat',
  'लज्जत': 'lazzat',
  'जिंदगी': 'zindagi',
  'ज़िंदगी': 'zindagi',
  'ज़िन्दगी': 'zindagi',
  'ख्वाब': 'khwaab',
  'ख़्वाब': 'khwaab',
  'तस्वीर': 'tasveer',
  'धड़कन': 'dhadkan',
  'इंतज़ार': 'intezaar',
  'इंतजार': 'intezaar',
  'ऐतबार': 'aitbaar',
  'वफ़ा': 'wafa',
  'वफा': 'wafa',
  'बेवफ़ा': 'bewafa',
  'बेवफा': 'bewafa',
  'जुदाई': 'judai',
  'तन्हाई': 'tanhai',
  'चाहत': 'chahat',
  'राहत': 'raahat',
  'खामोशी': 'khamoshi',
  'ख़ामोशी': 'khamoshi',
  'आंसू': 'aansu',
  'आँसू': 'aansu',
  'मुस्कान': 'muskaan',
  'जुनून': 'junoon',
  'प्यार': 'pyaar',
  'दिल': 'dil',
  'रूह': 'rooh',
  'दर्द': 'dard',
  'दुआ': 'dua',
  'साँस': 'saans',
  'सांस': 'saans',
  'साथ': 'saath',
  'उसकी': 'uski',
  'उसके': 'uske',
  'उसका': 'uska',
  'पहली': 'pehli',
  'पहला': 'pehla',
  'पहले': 'pehle',
  'में': 'mein',
  'मे': 'me',
  'होती': 'hoti',
  'होता': 'hota',
  'होते': 'hote',
  'है': 'hai',
  'हैं': 'hain',
  'था': 'tha',
  'थी': 'thi',
  'थे': 'the',
  'की': 'ki',
  'का': 'ka',
  'के': 'ke',
  'को': 'ko',
  'से': 'se',
  'ने': 'ne',
  'पर': 'par',
  'और': 'aur',
  'भी': 'bhi',
  'तो': 'toh',
  'एक': 'ek',
  'हर': 'har',
  'तरह': 'tarah',
  'नहीं': 'nahi',
  'नही': 'nahi',
  'ना': 'na',
  'ये': 'ye',
  'यह': 'yeh',
  'वो': 'woh',
  'वह': 'woh',
  'क्या': 'kya',
  'क्यों': 'kyun',
  'मैं': 'main',
  'हम': 'hum',
  'तुम': 'tum',
  'आप': 'aap',
  'तेरे': 'tere',
  'तेरी': 'teri',
  'तेरा': 'tera',
  'मेरे': 'mere',
  'मेरी': 'meri',
  'मेरा': 'mera',
  'कुछ': 'kuch',
  'कोई': 'koi',
  'सब': 'sab',
  'बहुत': 'bahut',
  'फिर': 'phir',
  'बस': 'bas',
  'बिना': 'bina',
  'जब': 'jab',
  'तब': 'tab',
  'अब': 'ab',
  'खुशबू': 'khushboo',
  'ख़ुशबू': 'khushboo',
  'खुशी': 'khushi',
  'ख़ुशी': 'khushi',
  'अल्फ़ाज़': 'alfaaz',
  'अल्फाज': 'alfaaz',
};

const DEV_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ऑ': 'o', 'ऍ': 'e',
};

const DEV_MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॉ': 'o', 'ॅ': 'e',
};

const DEV_CONSONANTS: Record<string, string> = {
  'क': 'k', 'क़': 'q', 'ख': 'kh', 'ख़': 'kh', 'ग': 'g', 'ग़': 'gh', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'ज़': 'z', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ड़': 'r', 'ढ': 'dh', 'ढ़': 'rh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'ऩ': 'n',
  'प': 'p', 'फ': 'ph', 'फ़': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ऱ': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
};

function fixHinglishToken(token: string): string {
  const match = token.match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/);
  if (!match) return token;
  const [, prefix, core, suffix] = match;
  const replacement = HINGLISH_SPELLING_FIXES[core.toLowerCase()];
  if (!replacement) return token;
  const shaped =
    core === core.toUpperCase() && core.length > 1
      ? replacement.toUpperCase()
      : core[0] === core[0].toUpperCase()
        ? replacement[0].toUpperCase() + replacement.slice(1)
        : replacement;
  return `${prefix}${shaped}${suffix}`;
}

function transliterateDevanagariWord(word: string): string {
  if (!DEVANAGARI_RE.test(word)) return fixHinglishToken(word);
  const punctMatch = word.match(/^([^\u0900-\u097F]*)([\u0900-\u097F]+)([^\u0900-\u097F]*)$/);
  const prefix = punctMatch?.[1] || '';
  const core = punctMatch?.[2] || word;
  const suffix = (punctMatch?.[3] || '').replace(/।/g, '.');

  if (DEVANAGARI_WORD_OVERRIDES[core]) {
    return `${prefix}${DEVANAGARI_WORD_OVERRIDES[core]}${suffix}`;
  }

  let out = '';
  const chars = Array.from(core);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];
    if (next === '़') {
      const combined = ch + next;
      if (DEV_CONSONANTS[combined]) {
        const afterNukta = chars[i + 2];
        out += DEV_CONSONANTS[combined];
        i++; // skip nukta
        if (afterNukta === '्') {
          i++;
        } else if (afterNukta && DEV_MATRAS[afterNukta]) {
          out += DEV_MATRAS[afterNukta];
          i++;
        } else if (i < chars.length - 1 && afterNukta !== 'ं' && afterNukta !== 'ँ') {
          out += 'a';
        }
        continue;
      }
    }
    if (DEV_VOWELS[ch]) {
      out += DEV_VOWELS[ch];
      continue;
    }
    if (DEV_CONSONANTS[ch]) {
      out += DEV_CONSONANTS[ch];
      if (next === '्') {
        i++;
      } else if (next && DEV_MATRAS[next]) {
        out += DEV_MATRAS[next];
        i++;
      } else if (i < chars.length - 1 && next !== 'ं' && next !== 'ँ' && next !== 'ः') {
        out += 'a';
      }
      continue;
    }
    if (ch === 'ं' || ch === 'ँ') {
      out += 'n';
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    if (ch === '।') {
      out += '.';
      continue;
    }
    if (DEV_MATRAS[ch]) {
      out += DEV_MATRAS[ch];
      continue;
    }
    if (ch !== '्' && ch !== '़') {
      out += ch;
    }
  }
  return `${prefix}${fixHinglishToken(out)}${suffix}`;
}

function inferAudioContentType(
  rawMime: string,
  filename: string,
  buf: Buffer,
): string {
  const extMatch = (filename || '').toLowerCase().match(/(\.[a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';
  const extMap: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.mp4': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.oga': 'audio/ogg',
    '.opus': 'audio/ogg',
    '.flac': 'audio/flac',
    '.webm': 'audio/webm',
    '.weba': 'audio/webm',
    '.amr': 'audio/amr',
    '.aiff': 'audio/aiff',
    '.aif': 'audio/aiff',
    '.wma': 'audio/x-ms-wma',
  };

  // Magic-byte sniffing so Deepgram always receives the true container MIME type
  if (buf && buf.byteLength >= 12) {
    if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WAVE') {
      return 'audio/wav';
    }
    if (buf.slice(0, 4).toString('ascii') === 'fLaC') {
      return 'audio/flac';
    }
    if (buf.slice(0, 4).toString('ascii') === 'OggS') {
      return 'audio/ogg';
    }
    if (buf.slice(0, 3).toString('ascii') === 'ID3') {
      return 'audio/mpeg';
    }
    if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
      // Distinguish ADTS AAC vs MPEG audio frame
      const layerBits = (buf[1] >> 1) & 0x03;
      return layerBits === 0 ? 'audio/aac' : 'audio/mpeg';
    }
    if (buf.slice(4, 8).toString('ascii') === 'ftyp') {
      return 'audio/mp4';
    }
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
      return 'audio/webm';
    }
  }

  const cleanMime = (rawMime || '').split(';')[0].trim().toLowerCase();
  const mimeAlias: Record<string, string> = {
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
  };
  if (cleanMime && mimeAlias[cleanMime]) return mimeAlias[cleanMime];
  if (ext && extMap[ext]) return extMap[ext];
  if (cleanMime.startsWith('audio/')) return cleanMime;
  return 'application/octet-stream';
}

interface DeepgramWord {
  word?: string;
  punctuated_word?: string;
  start?: number;
  end?: number;
}

interface DeepgramUtterance {
  start?: number;
  end?: number;
  transcript?: string;
  words?: DeepgramWord[];
}

interface DeepgramResponse {
  results?: {
    utterances?: DeepgramUtterance[];
    channels?: Array<{
      detected_language?: string;
      alternatives?: Array<{
        transcript?: string;
        words?: DeepgramWord[];
      }>;
    }>;
  };
}

interface RawMappedSegment {
  startTimeMs: number;
  endTimeMs: number;
  devanagariText: string;
  hinglishText: string;
  suggestedEmoji: string;
  words: Array<{
    devanagariWord: string;
    hinglishWord: string;
    startTimeMs: number;
    endTimeMs: number;
    isKeyword: boolean;
    emoji: string;
  }>;
}

function normKeywordToken(tok: string): string {
  return tok.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function isFillerToken(tok: string): boolean {
  const clean = normKeywordToken(tok);
  return !clean || clean.length <= 1 || FILLER_WORDS.has(clean);
}

function isFillerOnlyPhrase(tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  return tokens.every((t) => isFillerToken(t));
}

function pickHeuristicKeywordIndex(tokens: string[]): number {
  let bestIdx = 0;
  let bestScore = -1;
  tokens.forEach((tok, idx) => {
    const clean = normKeywordToken(tok);
    if (!clean) return;
    const isFiller = FILLER_WORDS.has(clean);
    const isEmotional = EMOTIONAL_KEYWORDS.has(clean);
    // Prefer emotional content words in balanced interior positions; ignore fillers
    const interiorBonus =
      tokens.length >= 3 && idx > 0 && idx < tokens.length - 1 ? 18 : 0;
    const score =
      (isEmotional ? 300 : 0) +
      (isFiller ? -100 : 120) +
      interiorBonus +
      Math.min(clean.length, 14) * 3;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

interface CleanedTimedWord {
  rawText: string;
  hinglishText: string;
  startTimeMs: number;
  endTimeMs: number;
}

const CLAUSE_BREAK_CONJUNCTIONS = new Set([
  'aur', 'lekin', 'magar', 'phir', 'fir', 'par', 'jab', 'tab', 'kyunki', 'jaise', 'ya',
  'and', 'but', 'when', 'while', 'because', 'then',
]);

function splitLongPoeticPhrase(phrase: CleanedTimedWord[]): CleanedTimedWord[][] {
  if (phrase.length <= 6) return [phrase];
  const out: CleanedTimedWord[][] = [];
  let remaining = phrase;

  while (remaining.length > 6) {
    // Search for the best natural clause boundary near the balanced middle (index 2..5)
    const ideal = Math.min(4, Math.ceil(remaining.length / 2));
    let bestSplit = -1;
    let bestScore = -Infinity;

    const minSplit = 2;
    const maxSplit = Math.min(remaining.length - 2, 6);
    for (let i = minSplit; i <= maxSplit; i++) {
      const prev = remaining[i - 1];
      const next = remaining[i];
      const gapMs = next.startTimeMs - prev.endTimeMs;
      let score = -Math.abs(i - ideal) * 8;
      if (/[.!?।]+$/.test(prev.rawText)) score += 120;
      else if (/[,;:—–]+$/.test(prev.rawText)) score += 85;
      if (gapMs >= 320) score += Math.min(60, gapMs / 10);
      if (CLAUSE_BREAK_CONJUNCTIONS.has(normKeywordToken(next.hinglishText))) score += 40;
      // Avoid breaking right before a trailing auxiliary like "hoti hai" / "hota hai" / "hai"
      if (isFillerToken(next.hinglishText) && next.hinglishText.toLowerCase() === 'hai') score -= 90;
      if (normKeywordToken(next.hinglishText) === 'hoti' || normKeywordToken(next.hinglishText) === 'hota') score -= 70;
      if (score > bestScore) {
        bestScore = score;
        bestSplit = i;
      }
    }

    if (bestSplit <= 0) {
      bestSplit = Math.min(5, remaining.length - 2);
    }
    out.push(remaining.slice(0, bestSplit));
    remaining = remaining.slice(bestSplit);
  }
  if (remaining.length > 0) out.push(remaining);
  return out;
}

function groupDeepgramUtterancesIntoPoeticScenes(
  utterances: DeepgramUtterance[],
  fallbackWords: DeepgramWord[],
  totalDurationMs: number,
  wantHinglish: boolean,
): RawMappedSegment[] {
  const cleanDgWord = (w: DeepgramWord): CleanedTimedWord | null => {
    const rawText = (w.punctuated_word || w.word || '').trim();
    if (!rawText) return null;
    const rawStartMs = Math.max(0, Math.round((Number(w.start) || 0) * 1000));
    const rawEndMs = Math.max(rawStartMs + 40, Math.round((Number(w.end) || 0) * 1000));
    const hinglishText = wantHinglish
      ? transliterateDevanagariWord(rawText)
      : fixHinglishToken(rawText);
    return {
      rawText,
      hinglishText,
      startTimeMs: Math.min(Math.max(40, totalDurationMs - 40), rawStartMs),
      endTimeMs: Math.min(totalDurationMs, rawEndMs),
    };
  };

  let rawPhrases: CleanedTimedWord[][] = [];

  if (Array.isArray(utterances) && utterances.length > 0) {
    for (const utt of utterances) {
      const uttWords = (utt.words || [])
        .map(cleanDgWord)
        .filter((w): w is CleanedTimedWord => Boolean(w));
      if (uttWords.length === 0) continue;

      // Respect hard sentence boundaries inside an utterance (., !, ?, ।)
      let current: CleanedTimedWord[] = [];
      for (const item of uttWords) {
        current.push(item);
        const endsSentence = /[.!?।]+$/.test(item.rawText);
        if (endsSentence && current.length >= 3) {
          rawPhrases.push(...splitLongPoeticPhrase(current));
          current = [];
        }
      }
      if (current.length > 0) {
        rawPhrases.push(...splitLongPoeticPhrase(current));
      }
    }
  } else {
    const cleaned = fallbackWords
      .map(cleanDgWord)
      .filter((w): w is CleanedTimedWord => Boolean(w));
    if (cleaned.length === 0) return [];

    // Group strictly by sentence/punctuation boundaries & clear breath pauses (>= 850ms)
    let current: CleanedTimedWord[] = [];
    for (let i = 0; i < cleaned.length; i++) {
      const item = cleaned[i];
      const prev = current[current.length - 1];
      const gapMs = prev ? item.startTimeMs - prev.endTimeMs : 0;
      const prevEndedSentence = prev ? /[.!?।]+$/.test(prev.rawText) : false;
      const prevPausedClause =
        prev ? /[,;:—–]+$/.test(prev.rawText) && current.length >= 4 : false;

      if (
        current.length > 0 &&
        ((prevEndedSentence && current.length >= 3) ||
          (gapMs >= 850 && current.length >= 3) ||
          (prevPausedClause && gapMs >= 260))
      ) {
        rawPhrases.push(...splitLongPoeticPhrase(current));
        current = [item];
      } else {
        current.push(item);
      }
    }
    if (current.length > 0) {
      rawPhrases.push(...splitLongPoeticPhrase(current));
    }
  }

  rawPhrases = rawPhrases.filter((p) => p.length > 0);
  if (rawPhrases.length === 0) return [];

  // Merge any filler-only phrase ("hoti hai", "ki tarah") or tiny 1-2 word orphan into neighbor
  // without creating bloated >7-word scenes that shrink typography
  const merged: CleanedTimedWord[][] = [];
  for (const phrase of rawPhrases) {
    const tokens = phrase.map((w) => w.hinglishText);
    const isOrphan = phrase.length <= 2 || isFillerOnlyPhrase(tokens);
    if (
      isOrphan &&
      merged.length > 0 &&
      merged[merged.length - 1].length + phrase.length <= 7
    ) {
      merged[merged.length - 1].push(...phrase);
    } else {
      merged.push([...phrase]);
    }
  }

  // If the very first phrase was filler-only / tiny, merge it forward if combined size stays compact
  if (
    merged.length > 1 &&
    (merged[0].length <= 2 || isFillerOnlyPhrase(merged[0].map((w) => w.hinglishText))) &&
    merged[0].length + merged[1].length <= 7
  ) {
    const head = merged.shift()!;
    merged[0] = [...head, ...merged[0]];
  }

  return merged.map((grp) => {
    const hinglishTokens = grp.map((g) => g.hinglishText);
    const keyIdx = pickHeuristicKeywordIndex(hinglishTokens);
    return {
      startTimeMs: grp[0].startTimeMs,
      endTimeMs: grp[grp.length - 1].endTimeMs,
      devanagariText: grp.map((g) => g.rawText).join(' '),
      hinglishText: hinglishTokens.join(' '),
      suggestedEmoji: '',
      words: grp.map((g, wi) => ({
        devanagariWord: g.rawText,
        hinglishWord: g.hinglishText,
        startTimeMs: g.startTimeMs,
        endTimeMs: g.endTimeMs,
        isKeyword: wi === keyIdx,
        emoji: '',
      })),
    };
  });
}

async function enrichSegmentsTextOnlyWithGemini(params: {
  segments: RawMappedSegment[];
  language: string;
  autoEmoji: boolean;
  detectedLanguage?: string;
}): Promise<{detectedLanguage?: string; segments: RawMappedSegment[]}> {
  const apiKey = getServerApiKey();
  if (!apiKey || params.segments.length === 0) {
    return {detectedLanguage: params.detectedLanguage, segments: params.segments};
  }

  const compactInput = params.segments.map((seg, sIdx) => ({
    sceneIndex: sIdx,
    text: seg.devanagariText || seg.hinglishText,
    words: seg.words.map((w, wIdx) => ({
      wordIndex: wIdx,
      text: w.devanagariWord || w.hinglishWord,
    })),
  }));

  const ai = getAiClient();
  const prompt = [
    `Clean up, transliterate, and polish these pre-timed poetic lyric scenes (text ONLY — never drop, split, merge, or reorder any wordIndex).`,
    `Target language mode: ${params.language}.`,
    `For every scene and wordIndex:`,
    `- devanagariWord/devanagariText: accurate native Devanagari script (for Hindi/Urdu/Hinglish) or original script.`,
    `- hinglishWord/hinglishText: natural, clean Bollywood/shayari Roman Hinglish (Latin script only — zero Devanagari characters!). Fix misheard words like "yaat"->"yaad", "MOHAMMAT"->"mohabbat", "AIHASAAS"/"ehsas"->"ehsaas", "kemat"/"kimat"/"qimat"->"keemat", "lajat"->"lazzat", "mulakat"->"mulaqaat", "jindagi"->"zindagi", "ishk"->"ishq", "khwab"->"khwaab".`,
    `- Mark EXACTLY 1 main emotional/poetic keyword per scene with isKeyword: true (e.g., yaad, mohabbat, ehsaas, keemat, ishq, sukoon, mulaqaat, dhadkan, dil, khwaab). NEVER mark filler/stop words: uski, pehli, mein, me, hoti, hota, hote, hai, hain, ki, ka, ke, ko, se, ne, par, ek, har, tarah, toh, bhi, aur, na, nahi, ye, yeh, wo, woh, tere, mere, apni.`,
    params.autoEmoji
      ? `Add 1 subtle relevant suggestedEmoji per scene (and leave word emoji empty).`
      : `Leave suggestedEmoji and emoji as empty strings "".`,
    `Scenes JSON:\n${JSON.stringify(compactInput)}`,
  ].join('\n');

  const interaction = await ai.interactions.create(
    {
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      system_instruction:
        'You are an expert Hindi, Urdu, and Hinglish shayari/lyric transliterator and spell-checker. Preserve every sceneIndex and exact wordIndex count verbatim.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ENRICH_SEGMENTS_SCHEMA,
      },
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    },
    NO_RETRY_REQUEST_OPTS,
  );

  const raw = extractJsonText(interaction.output_text || '{}');
  const parsed = JSON.parse(raw) as {
    detectedLanguage?: string;
    scenes?: Array<{
      sceneIndex: number;
      devanagariText?: string;
      hinglishText?: string;
      suggestedEmoji?: string;
      words?: Array<{
        wordIndex: number;
        devanagariWord?: string;
        hinglishWord?: string;
        isKeyword?: boolean;
        emoji?: string;
      }>;
    }>;
  };

  const sceneMap = new Map<number, NonNullable<typeof parsed.scenes>[number]>();
  for (const sc of parsed.scenes || []) {
    if (typeof sc.sceneIndex === 'number') {
      sceneMap.set(sc.sceneIndex, sc);
    }
  }

  const enriched = params.segments.map((seg, sIdx) => {
    const match = sceneMap.get(sIdx);
    if (!match) return seg;

    const wordMap = new Map<number, NonNullable<typeof match.words>[number]>();
    for (const mw of match.words || []) {
      if (typeof mw.wordIndex === 'number') {
        wordMap.set(mw.wordIndex, mw);
      }
    }

    const nextWords = seg.words.map((origWord, wIdx) => {
      const mw = wordMap.get(wIdx);
      if (!mw) return origWord;
      const candidateHinglish = mw.hinglishWord?.trim() || origWord.hinglishWord;
      const cleanHinglish = DEVANAGARI_RE.test(candidateHinglish)
        ? transliterateDevanagariWord(candidateHinglish)
        : fixHinglishToken(candidateHinglish);
      return {
        ...origWord,
        devanagariWord: mw.devanagariWord?.trim() || origWord.devanagariWord,
        hinglishWord: cleanHinglish,
        isKeyword: Boolean(mw.isKeyword) && !isFillerToken(cleanHinglish),
        emoji: params.autoEmoji ? mw.emoji || '' : '',
      };
    });

    // Enforce strictly ONE main emotional keyword per phrase
    const markedIndices = nextWords
      .map((w, idx) => (w.isKeyword && !isFillerToken(w.hinglishWord) ? idx : -1))
      .filter((idx) => idx >= 0);
    const chosenIdx =
      markedIndices.length === 1
        ? markedIndices[0]
        : pickHeuristicKeywordIndex(nextWords.map((w) => w.hinglishWord));
    nextWords.forEach((w, idx) => {
      w.isKeyword = idx === chosenIdx;
    });

    return {
      ...seg,
      devanagariText:
        match.devanagariText?.trim() ||
        nextWords.map((w) => w.devanagariWord).join(' '),
      hinglishText: nextWords.map((w) => w.hinglishWord).join(' '),
      suggestedEmoji: params.autoEmoji ? match.suggestedEmoji || '' : '',
      words: nextWords,
    };
  });

  return {
    detectedLanguage: parsed.detectedLanguage || params.detectedLanguage,
    segments: enriched,
  };
}

class DeepgramApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'DeepgramApiError';
    this.status = status;
    this.code = code;
  }
}

async function callDeepgramListen(params: {
  apiKey: string;
  audioBuffer: Buffer;
  contentType: string;
  model: 'nova-3' | 'nova-2';
  languageParam?: string;
  detectLanguage?: boolean;
  boostPoeticWords?: boolean;
}): Promise<DeepgramResponse> {
  const dgUrl = new URL('https://api.deepgram.com/v1/listen');
  dgUrl.searchParams.set('model', params.model);
  dgUrl.searchParams.set('smart_format', 'true');
  dgUrl.searchParams.set('punctuate', 'true');
  dgUrl.searchParams.set('utterances', 'true');
  dgUrl.searchParams.set('filler_words', 'false');

  if (params.detectLanguage) {
    if (params.model === 'nova-3') {
      dgUrl.searchParams.set('language', 'multi');
    } else {
      dgUrl.searchParams.set('detect_language', 'true');
    }
  } else if (params.languageParam) {
    dgUrl.searchParams.set('language', params.languageParam);
    if (params.model === 'nova-3' && params.languageParam === 'multi') {
      dgUrl.searchParams.append('language_hint', 'hi');
      dgUrl.searchParams.append('language_hint', 'en');
    }
  }

  // Note: Do not attach static shayari keyterms/keywords to general songs because
  // forcing unrelated vocabulary increases hallucinations on singing vocals and music.
  void POETIC_KEYWORDS_BOOST;

  console.log(
    `[deepgram] Calling model=${params.model} lang=${params.detectLanguage ? 'auto' : params.languageParam || 'default'} | Content-Type=${params.contentType} | bytes=${params.audioBuffer.byteLength}`,
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 22_000);

  let dgRes: Response;
  try {
    dgRes = await fetch(dgUrl.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Token ${params.apiKey}`,
        'Content-Type': params.contentType,
      },
      body: new Uint8Array(params.audioBuffer),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const msg = isAbort
      ? 'Deepgram transcription request timed out after 22s.'
      : err instanceof Error
        ? `Network error contacting Deepgram API: ${err.message}`
        : 'Network error contacting Deepgram API.';
    throw new DeepgramApiError(
      msg,
      isAbort ? 504 : 502,
      isAbort ? 'TIMEOUT' : 'DEEPGRAM_NETWORK_ERROR',
    );
  } finally {
    clearTimeout(timer);
  }

  if (!dgRes.ok) {
    const errBody = await dgRes.text().catch(() => '');
    let errDetail = `Deepgram API error (HTTP ${dgRes.status})`;
    let dgErrCode = '';
    try {
      const parsedErr = JSON.parse(errBody) as {
        err_msg?: string;
        message?: string;
        err_code?: string;
        category?: string;
      };
      errDetail = parsedErr.err_msg || parsedErr.message || errDetail;
      dgErrCode = parsedErr.err_code || parsedErr.category || '';
    } catch {
      if (errBody.trim()) errDetail = errBody.trim().slice(0, 240);
    }
    const code =
      dgRes.status === 401 || dgRes.status === 403
        ? 'DEEPGRAM_AUTH_ERROR'
        : dgRes.status === 429
          ? 'RESOURCE_EXHAUSTED'
          : dgErrCode || `DEEPGRAM_HTTP_${dgRes.status}`;
    const fullDetail = `Deepgram HTTP ${dgRes.status}${dgErrCode ? ` (${dgErrCode})` : ''}: ${errDetail}`;
    throw new DeepgramApiError(fullDetail, dgRes.status, code);
  }

  return (await dgRes.json()) as DeepgramResponse;
}

async function transcribeWithDeepgram(params: {
  audioBuffer: Buffer;
  mimeType: string;
  filename: string;
  language: string;
  autoEmoji: boolean;
  wordsPerScene: number;
  totalDurationMs: number;
}): Promise<{
  detectedLanguage: string;
  segments: RawMappedSegment[];
  engine: 'deepgram';
  modelUsed: 'nova-3' | 'nova-2';
  deepgramMs: number;
}> {
  const apiKey = getDeepgramApiKey();
  if (!apiKey) {
    throw new DeepgramApiError('DEEPGRAM_API_KEY is missing.', 503, 'DEEPGRAM_KEY_MISSING');
  }

  const audioBuffer = params.audioBuffer;
  if (!audioBuffer || audioBuffer.byteLength === 0) {
    throw new DeepgramApiError('Audio buffer is empty.', 400, 'EMPTY_AUDIO');
  }

  const contentType = inferAudioContentType(params.mimeType, params.filename, audioBuffer);
  const langLower = (params.language || '').toLowerCase();
  const isHindiUrduHinglish =
    langLower.includes('hinglish') ||
    langLower.includes('hindi') ||
    langLower.includes('urdu') ||
    langLower === 'hi' ||
    langLower === 'ur';
  const wantHinglish =
    langLower.includes('hinglish') ||
    (!langLower.includes('devanagari') && !langLower.includes('english') && isHindiUrduHinglish);
  const isEnglish = langLower.includes('english') && !isHindiUrduHinglish;

  const primaryLanguage = isHindiUrduHinglish ? 'hi' : isEnglish ? 'en' : undefined;
  const detectByDefault = !primaryLanguage;

  const dgStartMs = Date.now();
  let modelUsed: 'nova-3' | 'nova-2' = 'nova-3';
  let dgJson: DeepgramResponse;

  // Attempt 1: nova-3 with language=hi (or en / auto-detect); fallback to nova-2 on unsupported model/param errors
  try {
    dgJson = await callDeepgramListen({
      apiKey,
      audioBuffer,
      contentType,
      model: 'nova-3',
      languageParam: primaryLanguage,
      detectLanguage: detectByDefault,
      boostPoeticWords: isHindiUrduHinglish,
    });
  } catch (err: unknown) {
    if (
      err instanceof DeepgramApiError &&
      (err.status === 400 || err.status === 404 || err.status === 422)
    ) {
      console.warn(`[deepgram] nova-3 rejected (${err.message}); falling back to nova-2.`);
      modelUsed = 'nova-2';
      try {
        dgJson = await callDeepgramListen({
          apiKey,
          audioBuffer,
          contentType,
          model: 'nova-2',
          languageParam: primaryLanguage,
          detectLanguage: detectByDefault,
          boostPoeticWords: isHindiUrduHinglish,
        });
      } catch (err2: unknown) {
        if (
          err2 instanceof DeepgramApiError &&
          (err2.status === 400 || err2.status === 422) &&
          !detectByDefault
        ) {
          console.warn(`[deepgram] nova-2 lang=${primaryLanguage} rejected; retrying with detect_language=true.`);
          dgJson = await callDeepgramListen({
            apiKey,
            audioBuffer,
            contentType,
            model: 'nova-2',
            detectLanguage: true,
            boostPoeticWords: false,
          });
        } else {
          throw err2;
        }
      }
    } else {
      throw err;
    }
  }

  // If language=hi yielded an empty transcript, retry once with nova-2 detect_language=true
  let channel = dgJson.results?.channels?.[0];
  let alt = channel?.alternatives?.[0];
  let transcriptText = (alt?.transcript || '').trim();
  if (!transcriptText && isHindiUrduHinglish) {
    console.warn('[deepgram] Empty transcript with language=hi; retrying with nova-2 + detect_language=true.');
    try {
      const retryJson = await callDeepgramListen({
        apiKey,
        audioBuffer,
        contentType,
        model: 'nova-2',
        detectLanguage: true,
        boostPoeticWords: true,
      });
      const retryText = (retryJson.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim();
      if (retryText) {
        dgJson = retryJson;
        modelUsed = 'nova-2';
        channel = dgJson.results?.channels?.[0];
        alt = channel?.alternatives?.[0];
        transcriptText = retryText;
      }
    } catch {
      // Keep original empty result so Gemini fallback can handle it
    }
  }

  const deepgramMs = Date.now() - dgStartMs;
  const rawWords = alt?.words || [];
  const utterances = dgJson.results?.utterances || [];
  const detectedLang = channel?.detected_language || params.language;

  console.log(
    `[timing] Deepgram (${modelUsed}) call: ${deepgramMs}ms | Content-Type=${contentType} | utterances=${utterances.length} | words=${rawWords.length} | transcriptLen=${transcriptText.length}`,
  );

  let segments = groupDeepgramUtterancesIntoPoeticScenes(
    utterances,
    rawWords,
    params.totalDurationMs,
    wantHinglish,
  );

  // If Deepgram returned transcript text without word timings, synthesize even timings
  if (segments.length === 0 && transcriptText) {
    const tokens = transcriptText.split(/\s+/).filter(Boolean);
    const span = Math.max(400, params.totalDurationMs);
    const perWord = span / tokens.length;
    const synthWords: DeepgramWord[] = tokens.map((t, i) => ({
      word: t,
      punctuated_word: t,
      start: Number(((i * perWord) / 1000).toFixed(3)),
      end: Number((((i + 1) * perWord) / 1000).toFixed(3)),
    }));
    segments = groupDeepgramUtterancesIntoPoeticScenes(
      [],
      synthWords,
      params.totalDurationMs,
      wantHinglish,
    );
  }

  if (segments.length === 0 || !transcriptText) {
    return {
      detectedLanguage: detectedLang,
      segments: [],
      engine: 'deepgram',
      modelUsed,
      deepgramMs,
    };
  }

  // Run fast LLM transliteration & poetic spelling cleanup when Devanagari is returned in Hinglish mode
  // or for Hindi/Urdu/Hinglish tracks when GEMINI_API_KEY is available.
  const hasDevanagariOutput = segments.some((s) => DEVANAGARI_RE.test(s.devanagariText));
  if (getServerApiKey() && (hasDevanagariOutput || isHindiUrduHinglish || params.autoEmoji)) {
    try {
      const enriched = await withServerTimeout(
        enrichSegmentsTextOnlyWithGemini({
          segments,
          language: params.language,
          autoEmoji: params.autoEmoji,
          detectedLanguage: detectedLang,
        }),
        10_000,
        'Gemini polish',
      );
      return {
        detectedLanguage: enriched.detectedLanguage || detectedLang,
        segments: enriched.segments,
        engine: 'deepgram',
        modelUsed,
        deepgramMs,
      };
    } catch (enrichErr: unknown) {
      console.warn(
        `[deepgram] Gemini cleanup skipped (${enrichErr instanceof Error ? enrichErr.message : String(enrichErr)}); using deterministic transliteration.`,
      );
    }
  }

  return {
    detectedLanguage: detectedLang,
    segments,
    engine: 'deepgram',
    modelUsed,
    deepgramMs,
  };
}

function withServerTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export type ApiRequest = IncomingMessage & {
  body?: unknown;
  query?: Record<string, unknown>;
};

export type ApiResponse = ServerResponse;

const MAX_BODY_BYTES = 60 * 1024 * 1024;

export function sendJson(res: ApiResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function getQueryParams(req: ApiRequest): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (req.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      if (typeof v === 'string') out[k] = v;
      else if (Array.isArray(v) && typeof v[0] === 'string') out[k] = v[0];
    }
  }
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    parsed.searchParams.forEach((v, k) => {
      if (out[k] === undefined) out[k] = v;
    });
  } catch {
    // ignore malformed URL
  }
  return out;
}

async function readStreamBuffer(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Payload exceeds 60MB limit.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function readBodyBuffer(req: ApiRequest): Promise<{
  rawBuffer: Buffer;
  jsonBody: Record<string, unknown> | null;
}> {
  const b = req.body;
  if (Buffer.isBuffer(b)) {
    return {rawBuffer: b, jsonBody: null};
  }
  if (b instanceof Uint8Array) {
    return {rawBuffer: Buffer.from(b), jsonBody: null};
  }
  if (typeof b === 'string') {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (ct.includes('application/json')) {
      try {
        const parsed = JSON.parse(b);
        return {
          rawBuffer: Buffer.alloc(0),
          jsonBody: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {},
        };
      } catch {
        return {rawBuffer: Buffer.from(b, 'utf8'), jsonBody: null};
      }
    }
    return {rawBuffer: Buffer.from(b, 'binary'), jsonBody: null};
  }
  if (b && typeof b === 'object') {
    return {rawBuffer: Buffer.alloc(0), jsonBody: b as Record<string, unknown>};
  }

  // req.body was not pre-parsed (standard IncomingMessage stream in Node & @vercel/node binary uploads)
  if (req.readableEnded) {
    return {rawBuffer: Buffer.alloc(0), jsonBody: null};
  }

  const rawBuffer = await readStreamBuffer(req);
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('application/json') && rawBuffer.byteLength > 0) {
    try {
      const parsed = JSON.parse(rawBuffer.toString('utf8'));
      return {
        rawBuffer,
        jsonBody: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {},
      };
    } catch {
      return {rawBuffer, jsonBody: {}};
    }
  }
  return {rawBuffer, jsonBody: null};
}

export async function handleHealth(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, {error: 'Method not allowed.'});
    return;
  }
  const dgKey = getDeepgramApiKey();
  sendJson(res, 200, {
    ok: true,
    runtime: process.env.VERCEL ? 'vercel-node' : 'node',
    deepgramConfigured: Boolean(dgKey),
    deepgramKeyLength: dgKey.length,
    geminiFallbackEnabled: ENABLE_GEMINI_AUDIO_FALLBACK,
    aiConfigured: Boolean(dgKey || getServerApiKey()),
  });
}

export async function handleTranscribe(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, {error: 'Method not allowed. Use POST.'});
    return;
  }

  const reqStartMs = Date.now();
  const dgKey = getDeepgramApiKey();
  const hasDeepgram = Boolean(dgKey);
  const hasGemini = Boolean(getServerApiKey());

  if (!hasDeepgram && (!ENABLE_GEMINI_AUDIO_FALLBACK || !hasGemini)) {
    sendJson(res, 503, {
      code: 'DEEPGRAM_KEY_MISSING',
      engine: 'deepgram',
      engineLabel: 'Deepgram (nova-2)',
      fallbackReason: 'process.env.DEEPGRAM_API_KEY is empty or missing on server.',
      error:
        'DEEPGRAM_API_KEY is not reaching server (process.env.DEEPGRAM_API_KEY is empty). Check Environment Variables and redeploy.',
    });
    return;
  }

  let rawBuffer: Buffer = Buffer.alloc(0);
  let jsonBody: Record<string, unknown> | null = null;
  try {
    const read = await readBodyBuffer(req);
    rawBuffer = read.rawBuffer;
    jsonBody = read.jsonBody;
  } catch (readErr: unknown) {
    const msg = readErr instanceof Error ? readErr.message : 'Failed to read audio payload.';
    sendJson(res, 413, {error: msg, code: 'PAYLOAD_ERROR'});
    return;
  }

  const isBinaryBody = !jsonBody && rawBuffer.byteLength > 0;
  const body = (jsonBody || {}) as TranscribeBody;
  const q = getQueryParams(req);

  let audioBuffer: Buffer;
  let audioBase64Cache = '';
  if (isBinaryBody) {
    audioBuffer = rawBuffer;
  } else {
    const b64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    audioBase64Cache = b64;
    audioBuffer = b64 ? Buffer.from(b64, 'base64') : Buffer.alloc(0);
  }

  const rawHeaderMime =
    typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '';
  const headerFilename =
    typeof req.headers['x-audio-filename'] === 'string'
      ? req.headers['x-audio-filename']
      : typeof q.filename === 'string'
        ? q.filename
        : '';
  const mimeType = isBinaryBody
    ? rawHeaderMime.split(';')[0].trim() || 'application/octet-stream'
    : typeof body.mimeType === 'string' && body.mimeType
      ? body.mimeType.split(';')[0].trim()
      : 'application/octet-stream';

  const language =
    (typeof q.language === 'string' && q.language) ||
    (typeof body.language === 'string' && body.language) ||
    'Hinglish (Hindi -> Roman)';
  const autoEmoji =
    q.autoEmoji !== undefined ? q.autoEmoji !== 'false' : body.autoEmoji !== false;
  const durCandidate = Number(q.durationSec ?? body.durationSec);
  const durationSec = durCandidate > 0 ? durCandidate : 30;
  const speechStartSec = Math.max(
    0,
    Number(q.speechStartSec ?? body.speechStartSec) || 0,
  );
  const speechEndCandidate = Number(q.speechEndSec ?? body.speechEndSec);
  const speechEndSec =
    speechEndCandidate > speechStartSec
      ? Math.min(durationSec, speechEndCandidate)
      : durationSec;

  let activeSegmentsRaw: unknown = body.activeSegments;
  const headerSegments = req.headers['x-active-segments'];
  if (!activeSegmentsRaw && typeof headerSegments === 'string' && headerSegments.trim()) {
    try {
      activeSegmentsRaw = JSON.parse(headerSegments);
    } catch {
      activeSegmentsRaw = [];
    }
  }
  const activeSegments = Array.isArray(activeSegmentsRaw)
    ? activeSegmentsRaw
        .filter(
          (seg): seg is {startMs: number; endMs: number} =>
            Boolean(seg) &&
            typeof seg.startMs === 'number' &&
            typeof seg.endMs === 'number' &&
            seg.endMs > seg.startMs,
        )
        .slice(0, 60)
    : [];

  const wordsCandidate = Number(q.wordsPerScene ?? body.wordsPerScene);
  const wordsPerScene = wordsCandidate > 1 ? Math.min(10, wordsCandidate) : 6;

  if (!audioBuffer || audioBuffer.byteLength === 0) {
    sendJson(res, 400, {error: 'Missing or empty audio payload.', code: 'EMPTY_AUDIO'});
    return;
  }

  try {
    const totalDurationMs = Math.max(500, Math.round(durationSec * 1000));
    const speechStartMs = Math.max(0, Math.round(speechStartSec * 1000));
    const speechEndMs = Math.min(
      totalDurationMs,
      Math.max(speechStartMs + 200, Math.round(speechEndSec * 1000)),
    );

    let parsed: {
      detectedLanguage?: string;
      segments?: Array<{
        startTimeMs?: number;
        endTimeMs?: number;
        start?: number;
        end?: number;
        devanagariText: string;
        hinglishText: string;
        suggestedEmoji: string;
        words: Array<{
          devanagariWord: string;
          hinglishWord: string;
          startTimeMs?: number;
          endTimeMs?: number;
          start?: number;
          end?: number;
          isKeyword: boolean;
          emoji: string;
        }>;
      }>;
    } | null = null;
    let usedEngine: 'deepgram' | 'gemini' = 'deepgram';
    let dgModelUsed: 'nova-3' | 'nova-2' = 'nova-2';
    let fallbackReason = '';
    let deepgramMs = 0;
    let fallbackMs = 0;

    console.log(
      `[transcribe] Request (${isBinaryBody ? 'binary' : 'json-b64'}, bytes=${audioBuffer.byteLength}, mime=${mimeType}, filename=${headerFilename || 'none'}, dgKey=${hasDeepgram}, geminiKey=${hasGemini})`,
    );

    if (hasDeepgram) {
      try {
        const dgResult = await transcribeWithDeepgram({
          audioBuffer,
          mimeType,
          filename: headerFilename,
          language,
          autoEmoji,
          wordsPerScene,
          totalDurationMs,
        });
        deepgramMs = dgResult.deepgramMs;
        dgModelUsed = dgResult.modelUsed;

        const dgWords = dgResult.segments.flatMap((s) => s.words || []);
        const dgWordCount = dgWords.length;
        const dgChars = dgWords.reduce(
          (sum, w) => sum + (w.hinglishWord || w.devanagariWord || '').trim().length,
          0,
        );
        const activeSpanSec =
          activeSegments.length > 0
            ? Math.max(
                1,
                activeSegments.reduce(
                  (sum, seg) => sum + Math.max(0.2, (seg.endMs - seg.startMs) / 1000),
                  0,
                ),
              )
            : Math.max(1, totalDurationMs / 1000);

        const langLowerReq = language.toLowerCase();
        const requestedIndicOrEng =
          langLowerReq.includes('hinglish') ||
          langLowerReq.includes('hindi') ||
          langLowerReq.includes('urdu') ||
          langLowerReq.includes('english');
        const dgDetectedCode = (dgResult.detectedLanguage || '').toLowerCase().trim();
        const unlikelyMisdetectedLang = new Set([
          'id',
          'ms',
          'vi',
          'tl',
          'jw',
          'su',
          'so',
          'sw',
          'et',
          'lv',
          'lt',
          'fi',
          'da',
          'no',
          'sv',
          'nl',
          'cy',
          'af',
        ]);

        let dgRejectReason = '';
        if (dgResult.segments.length === 0 || dgWordCount === 0) {
          dgRejectReason = `Deepgram returned 0 words (audioBytes=${audioBuffer.byteLength})`;
        } else if (
          requestedIndicOrEng &&
          !langLowerReq.includes('detect') &&
          unlikelyMisdetectedLang.has(dgDetectedCode) &&
          (dgWordCount <= 10 || dgWordCount / activeSpanSec < 0.45)
        ) {
          dgRejectReason = `Deepgram likely mis-detected language '${dgDetectedCode}' with only ${dgWordCount} words across ${activeSpanSec.toFixed(1)}s`;
        } else if (
          totalDurationMs >= 10_000 &&
          activeSpanSec >= 6 &&
          (dgWordCount < 4 || dgWordCount / activeSpanSec < 0.24 || dgChars < 12)
        ) {
          dgRejectReason = `Deepgram sparse output (${dgWordCount} words across ${activeSpanSec.toFixed(1)}s vocal span)`;
        }

        if (!dgRejectReason) {
          parsed = {
            detectedLanguage: dgResult.detectedLanguage,
            segments: dgResult.segments,
          };
          usedEngine = 'deepgram';
          console.log(
            `[transcribe] Engine active: Deepgram (${dgModelUsed}) — ${deepgramMs}ms (scenes=${dgResult.segments.length}, words=${dgWordCount})`,
          );
        } else if (!ENABLE_GEMINI_AUDIO_FALLBACK || !hasGemini) {
          fallbackReason = dgRejectReason;
          parsed = {
            detectedLanguage: dgResult.detectedLanguage,
            segments: [],
          };
          usedEngine = 'deepgram';
          console.warn(`[transcribe] Rejected low-quality Deepgram output without Gemini fallback: ${dgRejectReason}`);
        } else {
          fallbackReason = dgRejectReason;
          console.warn(
            `[transcribe] ${fallbackReason}; switching to Gemini multimodal audio transcription.`,
          );
        }
      } catch (dgErr: unknown) {
        const dgMsg = dgErr instanceof Error ? dgErr.message : String(dgErr);
        fallbackReason = dgMsg;
        console.warn(`[transcribe] Deepgram failed (${dgMsg})`);
        if (!ENABLE_GEMINI_AUDIO_FALLBACK || !hasGemini) {
          res.setHeader('X-Transcribe-Engine', 'deepgram');
          if (dgErr instanceof DeepgramApiError) {
            sendJson(res, dgErr.status, {
              error: dgErr.message,
              code: dgErr.code,
              status: dgErr.status,
              engine: 'deepgram',
              engineLabel: 'Deepgram (nova-2)',
              fallbackReason: dgMsg,
            });
            return;
          }
          sendJson(res, 502, {
            error: dgMsg,
            code: 'DEEPGRAM_FAILED',
            status: 502,
            engine: 'deepgram',
            engineLabel: 'Deepgram (nova-2)',
            fallbackReason: dgMsg,
          });
          return;
        }
        console.warn('[transcribe] Switching to Gemini multimodal audio transcription.');
      }
    } else {
      fallbackReason = 'DEEPGRAM_API_KEY not configured on server';
      console.log(
        '[transcribe] DEEPGRAM_API_KEY missing; using Gemini multimodal audio transcription.',
      );
    }

    if (!parsed && ENABLE_GEMINI_AUDIO_FALLBACK && hasGemini) {
      const fbStart = Date.now();
      const fallbackBase64 = audioBase64Cache || audioBuffer.toString('base64');
      const envelopeHint =
        activeSegments.length > 0
          ? `Acoustic energy windows (ms): ${activeSegments
              .map((w) => `${Math.round(w.startMs)}-${Math.round(w.endMs)}`)
              .join(', ')}.`
          : `Acoustic energy starts around ${speechStartMs}ms and ends around ${speechEndMs}ms.`;

      const promptText = [
        `Listen carefully to the entire audio track (${durationSec.toFixed(2)}s, ${totalDurationMs}ms total), separating lead/chorus singing or spoken vocals from background instruments, drums, beats, and noise.`,
        `Transcribe ONLY real words genuinely sung or spoken by a human voice from 0ms to ${totalDurationMs}ms, grouped into natural lyric scenes of 2–${Math.max(4, Math.min(8, wordsPerScene))} words each.`,
        `IMPORTANT ACCURACY RULES:`,
        `- Handle Hindi, Bhojpuri, Punjabi, Urdu, English, and Hinglish code-switching naturally (keep exact regional words as sung; do not translate into another language).`,
        `- Keep repeated hooks and choruses verbatim with their actual timestamps whenever they are sung again.`,
        `- Skip pure instrumental sections, intros, outros, beat drops, and unintelligible muffled noise. NEVER invent, guess, or hallucinate random words when vocals cannot be clearly heard.`,
        `- If the track is purely instrumental or vocals are completely unintelligible noise, return {"detectedLanguage":"unknown","segments":[]}.`,
        envelopeHint,
        `User language preference: ${language}.`,
        `Output accurate integer millisecond timestamps (startTimeMs, endTimeMs) within 0..${totalDurationMs}ms aligned to when each sung/spoken word begins and ends.`,
        `Provide BOTH devanagariWord/devanagariText (native script when Indic, or exact word for English) AND hinglishWord/hinglishText (natural Romanized phonetic spelling).`,
        `Mark 1 meaningful content/hook word per scene with isKeyword: true (never filler words like hai, hain, ki, ka, ke, ko, mein, me, se, ne, ek, toh, bhi, aur, par, nahi, na, ye, yeh, wo, woh, the, a, is, in, on).`,
        autoEmoji
          ? `Assign 1 relevant emoji on key scenes via suggestedEmoji.`
          : `Omit emojis (empty string).`,
      ].join('\n');

      const audioAi = getAudioAiClient();
      const runGeminiAudioModel = async (modelName: string, timeoutMs: number) => {
        const interaction = await withServerTimeout(
          audioAi.interactions.create(
            {
              model: modelName,
              input: [
                {
                  type: 'audio',
                  mime_type: mimeType,
                  data: fallbackBase64,
                },
                {
                  type: 'text',
                  text: promptText,
                },
              ],
              system_instruction:
                'You are an expert multilingual music, shayari, and speech lyric transcriber (Hindi, Hinglish, Bhojpuri, Punjabi, Urdu, English). Transcribe only real audible lyrics with accurate millisecond word timestamps. Never hallucinate words for instrumental sections or unclear noise; return an empty segments array if no recognizable vocals are present.',
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: TRANSCRIBE_SCHEMA,
              },
              store: false,
            },
            NO_RETRY_REQUEST_OPTS,
          ),
          timeoutMs,
          `Gemini audio transcription (${modelName})`,
        );
        const raw = extractJsonText(interaction.output_text || '{}');
        return JSON.parse(raw) as NonNullable<typeof parsed>;
      };

      try {
        parsed = await runGeminiAudioModel('gemini-3.5-flash-lite', 22_000);
      } catch (liteErr: unknown) {
        console.warn(
          `[transcribe] gemini-3.5-flash-lite failed (${liteErr instanceof Error ? liteErr.message : String(liteErr)}); retrying with gemini-3.8-flash.`,
        );
        parsed = await runGeminiAudioModel('gemini-3.8-flash', 20_000);
      }

      if (
        (!parsed?.segments || parsed.segments.length === 0) &&
        totalDurationMs >= 5000 &&
        Date.now() - reqStartMs < 24_000
      ) {
        try {
          console.log('[transcribe] gemini-3.5-flash-lite returned 0 segments; retrying once with gemini-3.8-flash.');
          const retryParsed = await runGeminiAudioModel('gemini-3.8-flash', 20_000);
          if (retryParsed?.segments && retryParsed.segments.length > 0) {
            parsed = retryParsed;
          }
        } catch (retryErr: unknown) {
          console.warn(
            `[transcribe] gemini-3.8-flash retry warning: ${retryErr instanceof Error ? retryErr.message : String(retryErr)}`,
          );
        }
      }

      fallbackMs = Date.now() - fbStart;
      console.log(
        `[timing] Gemini audio transcription finished in ${fallbackMs}ms (scenes=${parsed?.segments?.length || 0})`,
      );
      usedEngine = 'gemini';
    }

    const rawSegs = parsed?.segments || [];
    const flatTimed: Array<{segIdx: number; wordIdx: number; startMs: number; endMs: number}> = [];

    rawSegs.forEach((seg, segIdx) => {
      const segStartFallbackMs =
        typeof seg.startTimeMs === 'number' && Number.isFinite(seg.startTimeMs)
          ? Math.round(seg.startTimeMs)
          : Math.round((Number(seg.start) || 0) * 1000);
      const segWords = seg.words || [];
      segWords.forEach((w, wordIdx) => {
        const rawStartMs =
          typeof w.startTimeMs === 'number' && Number.isFinite(w.startTimeMs)
            ? Math.round(w.startTimeMs)
            : typeof w.start === 'number' && Number.isFinite(w.start)
              ? Math.round(w.start * 1000)
              : segStartFallbackMs;
        const rawEndMs =
          typeof w.endTimeMs === 'number' && Number.isFinite(w.endTimeMs)
            ? Math.round(w.endTimeMs)
            : typeof w.end === 'number' && Number.isFinite(w.end)
              ? Math.round(w.end * 1000)
              : rawStartMs + 280;

        const sMs = Math.max(0, Math.min(totalDurationMs - 40, rawStartMs));
        const eMs = Math.max(sMs + 40, Math.min(totalDurationMs, rawEndMs));
        flatTimed.push({segIdx, wordIdx, startMs: sMs, endMs: eMs});
      });
    });

    if (usedEngine === 'gemini' && flatTimed.length > 0 && speechStartMs > 450) {
      const firstWordStart = flatTimed[0].startMs;
      if (firstWordStart < speechStartMs - 350) {
        const shiftMs = speechStartMs - firstWordStart;
        const lastWordEnd = flatTimed[flatTimed.length - 1].endMs;
        const maxSafeShift = Math.max(0, totalDurationMs - lastWordEnd);
        const appliedShift = Math.min(shiftMs, maxSafeShift);
        if (appliedShift > 100) {
          for (const item of flatTimed) {
            item.startMs = Math.min(totalDurationMs - 40, item.startMs + appliedShift);
            item.endMs = Math.min(totalDurationMs, Math.max(item.startMs + 40, item.endMs + appliedShift));
          }
        }
      }
    }

    for (let i = 1; i < flatTimed.length; i++) {
      const prev = flatTimed[i - 1];
      const curr = flatTimed[i];
      if (curr.startMs < prev.startMs + 40) {
        curr.startMs = Math.min(totalDurationMs - 40, prev.startMs + 40);
      }
      if (prev.endMs > curr.startMs) {
        prev.endMs = Math.max(prev.startMs + 40, curr.startMs);
      }
      if (curr.endMs < curr.startMs + 40) {
        curr.endMs = Math.min(totalDurationMs, curr.startMs + 40);
      }
    }

    const normTokenKey = (text: string) =>
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '')
        .trim();

    const wantHinglishOut =
      language.toLowerCase().includes('hinglish') ||
      (!language.toLowerCase().includes('devanagari') &&
        !language.toLowerCase().includes('english') &&
        (language.toLowerCase().includes('hindi') || language.toLowerCase().includes('urdu')));

    let flatIdx = 0;
    const mappedSegments = rawSegs.map((seg, idx) => {
      const words = (seg.words || []).map((w, wIdx) => {
        const t = flatTimed[flatIdx++];
        const sMs = t ? t.startMs : 0;
        const eMs = t ? t.endMs : 280;
        const rawCandidate = w.hinglishWord || w.devanagariWord || '';
        const cleanHinglish = wantHinglishOut
          ? transliterateDevanagariWord(rawCandidate)
          : fixHinglishToken(rawCandidate);
        const cleanDev =
          w.devanagariWord && w.devanagariWord !== w.hinglishWord
            ? w.devanagariWord
            : cleanHinglish;
        return {
          id: `w_${Date.now()}_${idx}_${wIdx}`,
          devanagariWord: cleanDev,
          hinglishWord: cleanHinglish,
          startTimeMs: sMs,
          endTimeMs: eMs,
          start: Number((sMs / 1000).toFixed(3)),
          end: Number((eMs / 1000).toFixed(3)),
          isKeyword: Boolean(w.isKeyword),
          sizeMultiplier: w.isKeyword ? 3.2 : 2.0,
          emoji: w.emoji || '',
        };
      });
      const segStartMs =
        words[0]?.startTimeMs ??
        Math.max(
          0,
          Math.round(
            typeof seg.startTimeMs === 'number'
              ? seg.startTimeMs
              : (Number(seg.start) || 0) * 1000,
          ),
        );
      const segEndMs =
        words[words.length - 1]?.endTimeMs ??
        Math.max(
          segStartMs + 200,
          Math.round(
            typeof seg.endTimeMs === 'number'
              ? seg.endTimeMs
              : (Number(seg.end) || 0) * 1000,
          ),
        );
      return {
        id: `cap_${Date.now()}_${idx}`,
        startTimeMs: segStartMs,
        endTimeMs: segEndMs,
        start: Number((segStartMs / 1000).toFixed(3)),
        end: Number((segEndMs / 1000).toFixed(3)),
        devanagariText: seg.devanagariText || seg.hinglishText || '',
        hinglishText: seg.hinglishText || seg.devanagariText || '',
        suggestedEmoji: seg.suggestedEmoji || '',
        words,
      };
    });

    const maxSceneWords = Math.max(5, Math.min(8, wordsPerScene + 1));
    const balancedMappedSegments: typeof mappedSegments = [];
    mappedSegments.forEach((seg) => {
      if (seg.words.length <= maxSceneWords) {
        balancedMappedSegments.push(seg);
        return;
      }
      const chunkCount = Math.ceil(seg.words.length / Math.max(4, wordsPerScene));
      const chunkSize = Math.ceil(seg.words.length / chunkCount);
      for (let c = 0; c < seg.words.length; c += chunkSize) {
        const chunkWords = seg.words.slice(c, c + chunkSize);
        if (chunkWords.length === 0) continue;
        const cStart = chunkWords[0].startTimeMs;
        const cEnd = chunkWords[chunkWords.length - 1].endTimeMs;
        balancedMappedSegments.push({
          ...seg,
          id: `${seg.id}_${c}`,
          startTimeMs: cStart,
          endTimeMs: cEnd,
          start: Number((cStart / 1000).toFixed(3)),
          end: Number((cEnd / 1000).toFixed(3)),
          hinglishText: chunkWords.map((w) => w.hinglishWord).join(' '),
          devanagariText: chunkWords.map((w) => w.devanagariWord).join(' '),
          words: chunkWords,
        });
      }
    });

    type MappedWord = (typeof mappedSegments)[number]['words'][number];
    interface FlatServerWord {
      segIdx: number;
      word: MappedWord;
      key: string;
    }
    const flatEntries: FlatServerWord[] = [];
    balancedMappedSegments.forEach((seg, segIdx) => {
      seg.words.forEach((word) => {
        const key = normTokenKey(word.hinglishWord || word.devanagariWord);
        if (key) flatEntries.push({segIdx, word, key});
      });
    });

    const dedupedPass1: FlatServerWord[] = [];
    for (const entry of flatEntries) {
      const prev = dedupedPass1[dedupedPass1.length - 1];
      const gapMs = prev ? entry.word.startTimeMs - prev.word.endTimeMs : Number.POSITIVE_INFINITY;
      const echoDurationMs = entry.word.endTimeMs - entry.word.startTimeMs;
      // Only collapse micro-stutter ASR echoes (<100ms gap and brief duplicate token), preserving real repeated sung words/hooks
      if (prev && entry.key && entry.key === prev.key && gapMs < 100 && echoDurationMs < 380) {
        const mergedEnd = Math.max(prev.word.endTimeMs, entry.word.endTimeMs);
        prev.word = {
          ...prev.word,
          endTimeMs: mergedEnd,
          end: Number((mergedEnd / 1000).toFixed(3)),
          isKeyword: prev.word.isKeyword || entry.word.isKeyword,
        };
        continue;
      }
      dedupedPass1.push(entry);
    }

    const dedupedPass2: FlatServerWord[] = [];
    let dIdx = 0;
    while (dIdx < dedupedPass1.length) {
      let skipped = false;
      for (const phraseLen of [3, 2]) {
        if (dedupedPass2.length >= phraseLen && dIdx + phraseLen <= dedupedPass1.length) {
          let match = true;
          for (let k = 0; k < phraseLen; k++) {
            if (dedupedPass2[dedupedPass2.length - phraseLen + k].key !== dedupedPass1[dIdx + k].key) {
              match = false;
              break;
            }
          }
          if (match) {
            const keptLast = dedupedPass2[dedupedPass2.length - 1];
            const echoFirst = dedupedPass1[dIdx];
            const echoLast = dedupedPass1[dIdx + phraseLen - 1];
            const phraseGapMs = echoFirst.word.startTimeMs - keptLast.word.endTimeMs;
            const echoSpanMs = echoLast.word.endTimeMs - echoFirst.word.startTimeMs;
            // Preserve genuine repeated chorus phrases; collapse only tight ASR loop artifacts (<110ms gap, short span)
            if (phraseGapMs < 110 && echoSpanMs < phraseLen * 340) {
              const mergedEnd = Math.max(keptLast.word.endTimeMs, echoLast.word.endTimeMs);
              keptLast.word = {
                ...keptLast.word,
                endTimeMs: mergedEnd,
                end: Number((mergedEnd / 1000).toFixed(3)),
              };
              dIdx += phraseLen;
              skipped = true;
              break;
            }
          }
        }
      }
      if (!skipped) {
        dedupedPass2.push(dedupedPass1[dIdx]);
        dIdx += 1;
      }
    }

    const groupedClean = new Map<number, MappedWord[]>();
    for (const item of dedupedPass2) {
      const list = groupedClean.get(item.segIdx) || [];
      list.push(item.word);
      groupedClean.set(item.segIdx, list);
    }

    const segments = balancedMappedSegments
      .map((seg, segIdx) => {
        const cleanWords = groupedClean.get(segIdx) || [];
        if (cleanWords.length === 0) return null;
        const segStartMs = cleanWords[0].startTimeMs;
        const segEndMs = cleanWords[cleanWords.length - 1].endTimeMs;
        return {
          ...seg,
          startTimeMs: segStartMs,
          endTimeMs: segEndMs,
          start: Number((segStartMs / 1000).toFixed(3)),
          end: Number((segEndMs / 1000).toFixed(3)),
          hinglishText: cleanWords.map((w) => w.hinglishWord).join(' '),
          devanagariText: cleanWords.map((w) => w.devanagariWord).join(' '),
          words: (() => {
            const validKeys = cleanWords
              .map((w, wi) => (w.isKeyword && !isFillerToken(w.hinglishWord) ? wi : -1))
              .filter((wi) => wi >= 0);
            const singleKeyIdx =
              validKeys.length === 1
                ? validKeys[0]
                : pickHeuristicKeywordIndex(cleanWords.map((w) => w.hinglishWord));
            return cleanWords.map((w, wi) => ({
              ...w,
              isKeyword: wi === singleKeyIdx,
              sizeMultiplier: wi === singleKeyIdx ? 3.8 : 2.0,
            }));
          })(),
        };
      })
      .filter((seg): seg is NonNullable<typeof seg> => seg !== null);

    const serverTotalMs = Date.now() - reqStartMs;
    const engineLabel =
      usedEngine === 'deepgram'
        ? `Deepgram (${dgModelUsed})`
        : 'Gemini Audio (gemini-3.5-flash-lite)';
    res.setHeader('X-Transcribe-Engine', usedEngine);

    if (segments.length === 0) {
      console.warn(
        `[transcribe] No clear vocals recognized after ${serverTotalMs}ms (engine=${usedEngine}, deepgramMs=${deepgramMs}, fallbackMs=${fallbackMs})`,
      );
      sendJson(res, 422, {
        error:
          'Vocals could not be recognized clearly in this audio. The track may be purely instrumental, muted, or vocals may be buried under loud music. Try a clearer vocal clip or shorter chorus section.',
        code: 'UNRECOGNIZED_VOCALS',
        detectedLanguage: parsed?.detectedLanguage || language,
        engine: usedEngine,
        engineLabel,
        timings: {
          deepgramMs,
          fallbackMs,
          serverTotalMs,
        },
        ...(fallbackReason ? {fallbackReason} : {}),
        segments: [],
      });
      return;
    }

    console.log(
      `[timing] /api/transcribe finished in ${serverTotalMs}ms (engine=${usedEngine}, deepgramMs=${deepgramMs}, fallbackMs=${fallbackMs}, scenes=${segments.length})`,
    );

    sendJson(res, 200, {
      detectedLanguage: parsed?.detectedLanguage || language,
      engine: usedEngine,
      engineLabel,
      timings: {
        deepgramMs,
        fallbackMs,
        serverTotalMs,
      },
      ...(usedEngine === 'gemini' && fallbackReason ? {fallbackReason} : {}),
      segments,
    });
  } catch (err: unknown) {
    const parsedErr = extractGeminiError(err, 'Transcription request failed.');
    console.warn(`Transcription API warning (${parsedErr.code}): ${parsedErr.message}`);
    sendJson(res, parsedErr.status, {
      error: parsedErr.message,
      code: parsedErr.code,
    });
  }
}

export async function handleTransliterate(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, {error: 'Method not allowed. Use POST.'});
    return;
  }
  if (!getServerApiKey()) {
    sendJson(res, 503, {
      error: 'GEMINI_API_KEY is not configured in Environment Variables.',
    });
    return;
  }

  let jsonBody: Record<string, unknown> | null = null;
  try {
    const read = await readBodyBuffer(req);
    jsonBody = read.jsonBody;
  } catch {
    jsonBody = null;
  }

  const body = (jsonBody || {}) as TransliterateBody & {targetLanguage?: string};
  const lines = Array.isArray(body.lines) ? body.lines.slice(0, 60) : [];
  const targetScript =
    body.targetScript === 'devanagari' ? 'devanagari' : 'hinglish';
  const targetLanguage =
    typeof body.targetLanguage === 'string' ? body.targetLanguage.trim() : '';

  if (lines.length === 0) {
    sendJson(res, 400, {error: 'No caption lines supplied.'});
    return;
  }

  try {
    const instructionText = targetLanguage
      ? `Translate each caption line naturally into ${targetLanguage}. Put the translated text in BOTH hinglishText (or Romanized script if non-Latin) AND devanagariText (or native script for ${targetLanguage}), highlight 1-2 hook keywords, and suggest 1 relevant emoji.\nLines JSON:\n${JSON.stringify(lines)}`
      : `Convert each caption line into BOTH natural Hindi Devanagari and creator-friendly Hinglish (Roman Hindi), highlight 1-2 hook keywords, and suggest 1 relevant emoji.\nTarget primary script: ${targetScript}.\nLines JSON:\n${JSON.stringify(lines)}`;

    const ai = getAiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create(
        {
          model: 'gemini-3.5-flash-lite',
          input: instructionText,
          system_instruction:
            'Preserve exact IDs. Output accurate, creator-friendly translations/transliterations without altering timing or meaning.',
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: TRANSLITERATE_SCHEMA,
          },
          store: false,
        },
        NO_RETRY_REQUEST_OPTS,
      ),
    );

    const raw = interaction.output_text?.trim() || '{"items":[]}';
    const parsed = JSON.parse(raw);
    sendJson(res, 200, parsed);
  } catch (err: unknown) {
    const parsedErr = extractGeminiError(err, 'Transliteration failed.');
    console.warn(`Transliterate API warning (${parsedErr.code}): ${parsedErr.message}`);
    sendJson(res, parsedErr.status, {
      error: parsedErr.message,
      code: parsedErr.code,
    });
  }
}

export async function handleTts(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, {error: 'Method not allowed. Use POST.'});
    return;
  }
  if (!getServerApiKey()) {
    sendJson(res, 503, {
      error: 'GEMINI_API_KEY is not configured in Environment Variables.',
    });
    return;
  }

  let jsonBody: Record<string, unknown> | null = null;
  try {
    const read = await readBodyBuffer(req);
    jsonBody = read.jsonBody;
  } catch {
    jsonBody = null;
  }

  const body = (jsonBody || {}) as TtsBody;
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const voice =
    typeof body.voice === 'string' && body.voice ? body.voice : 'Kore';
  const style =
    typeof body.style === 'string' && body.style
      ? body.style
      : 'Expressive, clear short-form video narrator';

  if (!text) {
    sendJson(res, 400, {error: 'Please enter script text first.'});
    return;
  }

  try {
    const audioAi = getAudioAiClient();
    const interaction = await withRetry(() =>
      audioAi.interactions.create(
        {
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: text.slice(0, 1500),
              annotations: [
                {
                  type: 'speech_metadata',
                  style,
                },
              ],
            },
          ],
          response_format: {type: 'audio'},
          generation_config: {
            speech_config: [
              {
                voice,
              },
            ],
          },
          store: false,
        },
        NO_RETRY_REQUEST_OPTS,
      ),
    );

    const audio = interaction.output_audio;
    if (!audio?.data) {
      sendJson(res, 502, {error: 'No audio returned from voice generator.'});
      return;
    }

    sendJson(res, 200, {
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err: unknown) {
    const parsedErr = extractGeminiError(err, 'Text-to-Voice generation failed.');
    console.warn(`TTS API warning (${parsedErr.code}): ${parsedErr.message}`);
    sendJson(res, parsedErr.status, {
      error: parsedErr.message,
      code: parsedErr.code,
    });
  }
}

export async function handleApiDispatch(req: ApiRequest, res: ApiResponse): Promise<void> {
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    pathname = '/';
  }
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  if (cleanPath === '/api/health' || cleanPath === '/api/index' || cleanPath === '/api') {
    await handleHealth(req, res);
    return;
  }
  if (cleanPath === '/api/transcribe') {
    await handleTranscribe(req, res);
    return;
  }
  if (cleanPath === '/api/transliterate') {
    await handleTransliterate(req, res);
    return;
  }
  if (cleanPath === '/api/tts') {
    await handleTts(req, res);
    return;
  }
  sendJson(res, 404, {error: `Unknown API route: ${cleanPath}`});
}

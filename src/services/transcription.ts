import {CaptionSegment} from '../types/editor';
import {
  cleanTranscriptionSegments,
  msToSec,
  normalizeCaptionTimings,
  secToMs,
} from '../utils/syncTiming';
import {extractAudioForAI} from './audioTools';

export const SUPPORTED_LANGUAGES: string[] = [
  'Hinglish (Hindi -> Roman)',
  'Hindi (Devanagari)',
  'English',
  'Urdu (اردو)',
  'Punjabi (ਪੰਜਾਬੀ)',
  'Bengali (বাংলা)',
  'Benglish (Bengali -> Roman)',
  'Tamil (தமிழ்)',
  'Tanglish (Tamil -> Roman)',
  'Telugu (తెలుగు)',
  'Tenglish (Telugu -> Roman)',
  'Odia (ଓଡ଼ିଆ)',
  'Odia in English (Odia -> Roman)',
  'Marathi (मराठी)',
  'Nepali (नेपाली)',
  'Gujarati (ગુજરાતી)',
  'Kannada (ಕನ್ನಡ)',
  'Malayalam (മലയാളം)',
  'Spanish (Español)',
  'French (Français)',
  'German (Deutsch)',
  'Arabic (العربية)',
  'Portuguese (Português)',
  'Indonesian (Bahasa)',
  'Japanese (日本語)',
  'Korean (한국어)',
  'Mandarin Chinese (中文)',
  'Russian (Русский)',
  'Turkish (Türkçe)',
  'Vietnamese (Tiếng Việt)',
  'Thai (ไทย)',
  'Detect Language',
];

export class TranscriptionApiError extends Error {
  status: number;
  code: string;
  engine?: string;
  fallbackReason?: string;
  constructor(
    message: string,
    status: number,
    code: string,
    engine?: string,
    fallbackReason?: string,
  ) {
    super(message);
    this.name = 'TranscriptionApiError';
    this.status = status;
    this.code = code;
    this.engine = engine;
    this.fallbackReason = fallbackReason;
  }
}

let inFlightTranscribe: Promise<{
  detectedLanguage: string;
  segments: CaptionSegment[];
  speechStartSec: number;
  engine?: string;
}> | null = null;
let inFlightController: AbortController | null = null;

export function cancelInFlightTranscription(): void {
  if (inFlightController) {
    try {
      inFlightController.abort(new DOMException('Cancelled by user', 'AbortError'));
    } catch {
      inFlightController.abort();
    }
    inFlightController = null;
  }
  inFlightTranscribe = null;
}

export async function generateAICaptionsFromMedia(params: {
  sourceUrl: string;
  fileName?: string;
  durationHintSec?: number;
  language: string;
  autoEmoji: boolean;
  wordsPerScene?: number;
  signal?: AbortSignal;
  onStage?: (stage: 'preparing' | 'uploading' | 'transcribing', detail?: string) => void;
}): Promise<{
  detectedLanguage: string;
  segments: CaptionSegment[];
  speechStartSec: number;
  engine?: string;
}> {
  if (inFlightTranscribe) {
    cancelInFlightTranscription();
  }

  const controller = new AbortController();
  inFlightController = controller;

  const onExternalAbort = () => {
    controller.abort(params.signal?.reason || new DOMException('Aborted', 'AbortError'));
  };
  if (params.signal) {
    if (params.signal.aborted) {
      onExternalAbort();
    } else {
      params.signal.addEventListener('abort', onExternalAbort, {once: true});
    }
  }

  const runPromise = (async () => {
    params.onStage?.('preparing', 'Preparing audio file...');
    const {
      audioBlob,
      mimeType,
      durationSec,
      speechStartSec,
      speechEndSec,
      activeSegments,
      timings: prepTimings,
    } = await extractAudioForAI(
      params.sourceUrl,
      params.fileName || '',
      params.durationHintSec || 30,
    );

    if (controller.signal.aborted) {
      throw new TranscriptionApiError('Transcription cancelled.', 499, 'CANCELLED');
    }

    const sizeKb = Math.max(1, Math.round(audioBlob.size / 1024));
    params.onStage?.('uploading', `Sending ${sizeKb} KB audio to transcription server...`);

    const qs = new URLSearchParams({
      language: params.language,
      autoEmoji: String(params.autoEmoji),
      durationSec: String(durationSec),
      speechStartSec: String(speechStartSec),
      speechEndSec: String(speechEndSec),
      wordsPerScene: String(params.wordsPerScene || 6),
    });
    if (params.fileName) {
      qs.set('filename', params.fileName);
    }

    const timeoutMs = 65_000;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException('Request timed out', 'AbortError'));
    }, timeoutMs);

    const uploadStart = performance.now();
    let response: Response;
    try {
      params.onStage?.('transcribing', `Listening & syncing words (${sizeKb} KB)...`);
      response = await fetch(`/api/transcribe?${qs.toString()}`, {
        method: 'POST',
        headers: {
          'Content-Type': mimeType || 'application/octet-stream',
          ...(params.fileName ? {'X-Audio-Filename': params.fileName} : {}),
          'X-Active-Segments': JSON.stringify(activeSegments.slice(0, 40)),
        },
        body: audioBlob,
        signal: controller.signal,
      });
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (timedOut) {
        throw new TranscriptionApiError(
          'Server transcription timed out after 65s. Please tap Retry or check your API key / network.',
          504,
          'TIMEOUT',
        );
      }
      if (controller.signal.aborted) {
        throw new TranscriptionApiError('Transcription cancelled.', 499, 'CANCELLED');
      }
      const netMsg = err instanceof Error ? err.message : 'Network error reaching transcription API.';
      throw new TranscriptionApiError(netMsg, 502, 'NETWORK_ERROR');
    } finally {
      clearTimeout(timeoutId);
    }
    const roundTripMs = Math.round(performance.now() - uploadStart);

    const respType = (response.headers.get('content-type') || '').toLowerCase();
    const rawText = await response.text().catch(() => '');
    let data: {
      detectedLanguage?: string;
      engine?: 'deepgram' | 'gemini';
      engineLabel?: string;
      fallbackReason?: string;
      timings?: {
        deepgramMs?: number;
        fallbackMs?: number;
        serverTotalMs?: number;
      };
      segments?: CaptionSegment[];
      error?: string;
      code?: string;
    } = {};

    let parseFailedText = '';
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      if (respType.includes('text/html') || rawText.trim().startsWith('<!')) {
        throw new TranscriptionApiError(
          `Backend API /api/transcribe returned HTML instead of JSON (HTTP ${response.status}). Make sure the server / Vercel API function is deployed properly.`,
          response.status || 502,
          'API_ROUTE_HTML',
        );
      }
      parseFailedText = rawText.replace(/\s+/g, ' ').trim().slice(0, 180);
    }

    if (!response.ok) {
      console.warn(
        `[timing] Failed upload+transcribe in ${roundTripMs}ms (decode=${prepTimings.decodeMs}ms, encode=${prepTimings.encodeMs}ms)`,
      );
      const fallbackMsg =
        response.status === 413
          ? 'Audio file exceeds serverless 4.5 MB upload limit. Please use a shorter clip or compressed MP3.'
          : parseFailedText
            ? `Server returned HTTP ${response.status}: ${parseFailedText}`
            : `AI transcription failed (HTTP ${response.status}).`;
      throw new TranscriptionApiError(
        data.error || fallbackMsg,
        response.status,
        data.code || (response.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'TRANSCRIBE_ERROR'),
        data.engineLabel || data.engine,
        data.fallbackReason,
      );
    }

    const totalMs =
      prepTimings.fetchMs + prepTimings.decodeMs + prepTimings.encodeMs + roundTripMs;
    console.info(
      `[timing] Done in ${totalMs}ms | decode=${prepTimings.decodeMs}ms | encode=${prepTimings.encodeMs}ms | upload+API=${roundTripMs}ms (deepgram=${data.timings?.deepgramMs ?? 0}ms, server=${data.timings?.serverTotalMs ?? 0}ms) | engine=${data.engineLabel || data.engine || 'unknown'}${data.fallbackReason ? ` (${data.fallbackReason})` : ''}`,
    );

    return {
      detectedLanguage: data.detectedLanguage || params.language,
      segments: normalizeCaptionTimings(
        cleanTranscriptionSegments(data.segments || []),
        durationSec,
      ),
      speechStartSec,
      engine: data.engineLabel || data.engine,
    };
  })().finally(() => {
    params.signal?.removeEventListener('abort', onExternalAbort);
    if (inFlightController === controller) {
      inFlightController = null;
      inFlightTranscribe = null;
    }
  });

  inFlightTranscribe = runPromise;
  return runPromise;
}

export async function transliterateCaptionsBatch(
  segments: CaptionSegment[],
  targetScript: 'devanagari' | 'hinglish',
  targetLanguage?: string,
): Promise<
  Array<{
    id: string;
    devanagariText: string;
    hinglishText: string;
    suggestedEmoji: string;
    keywords: string[];
  }>
> {
  const lines = segments.map((s) => ({
    id: s.id,
    text: targetScript === 'devanagari' ? s.hinglishText : s.devanagariText,
  }));

  const response = await fetch('/api/transliterate', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({lines, targetScript, targetLanguage}),
  });
  const data = (await response.json().catch(() => ({}))) as {
    items?: Array<{
      id: string;
      devanagariText: string;
      hinglishText: string;
      suggestedEmoji: string;
      keywords: string[];
    }>;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Transliteration failed.');
  }
  return data.items || [];
}

export async function generateAiVoiceWavUrl(params: {
  text: string;
  voice?: string;
  style?: string;
}): Promise<{url: string; duration: number}> {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
  };
  if (!res.ok || !data.audioBase64) {
    throw new Error(data.error || 'Voice generation failed.');
  }
  const binary = atob(data.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], {type: data.mimeType || 'audio/wav'});
  const url = URL.createObjectURL(blob);

  const el = new Audio(url);
  const duration = await new Promise<number>((resolve) => {
    el.onloadedmetadata = () => resolve(el.duration || 5);
    el.onerror = () => resolve(5);
  });
  return {url, duration};
}

export function createSimpleSegmentFromText(
  text: string,
  start: number,
  end: number,
  otherScriptText?: string,
): CaptionSegment {
  const clean = text.trim();
  const tokens = clean.split(/\s+/).filter(Boolean);
  const altTokens = (otherScriptText || clean).trim().split(/\s+/).filter(Boolean);
  const startMs = secToMs(start);
  const endMs = Math.max(startMs + 400, secToMs(end));
  const spanMs = endMs - startMs;
  const perWordMs = spanMs / Math.max(1, tokens.length);

  return {
    id: `cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    startTimeMs: startMs,
    endTimeMs: endMs,
    start: msToSec(startMs),
    end: msToSec(endMs),
    hinglishText: clean,
    devanagariText: otherScriptText?.trim() || clean,
    suggestedEmoji: '',
    words: tokens.map((tok, idx) => {
      const isKey = idx === Math.floor(tokens.length / 2);
      const wStartMs = Math.round(startMs + idx * perWordMs);
      const wEndMs = Math.max(wStartMs + 40, Math.round(startMs + (idx + 1) * perWordMs));
      return {
        id: `w_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        hinglishWord: tok,
        devanagariWord: altTokens[idx] || tok,
        startTimeMs: wStartMs,
        endTimeMs: wEndMs,
        start: msToSec(wStartMs),
        end: msToSec(wEndMs),
        isKeyword: isKey,
        sizeMultiplier: isKey ? 3.8 : 2.0,
        emoji: '',
      };
    }),
  };
}

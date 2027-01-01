import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AlertCircle, RefreshCw, Sparkles, X} from 'lucide-react';
import {
  cancelInFlightTranscription,
  generateAICaptionsFromMedia,
  TranscriptionApiError,
} from '../../services/transcription';
import {useEditorStore} from '../../store/useEditorStore';

const STATUS_MESSAGES = [
  'Preparing audio...',
  'Uploading & listening to every word...',
  'Syncing word-level timestamps...',
  'Building kinetic scenes...',
];

export const GeneratingScreen: React.FC = () => {
  const flowMode = useEditorStore((s) => s.flowMode);
  const pickedMediaName = useEditorStore((s) => s.pickedMediaName);
  const pickedMediaUrl = useEditorStore((s) => s.pickedMediaUrl);
  const pickedMediaKind = useEditorStore((s) => s.pickedMediaKind);
  const clips = useEditorStore((s) => s.clips);
  const selectedLanguage = useEditorStore((s) => s.selectedLanguage);
  const captionStyle = useEditorStore((s) => s.captionStyle);
  const wordsPerScene = useEditorStore((s) => s.wordsPerScene);

  const setCaptions = useEditorStore((s) => s.setCaptions);
  const setDetectedSpeechStartSec = useEditorStore((s) => s.setDetectedSpeechStartSec);
  const setScreen = useEditorStore((s) => s.setScreen);
  const saveDraftNow = useEditorStore((s) => s.saveDraftNow);

  const [progress, setProgress] = useState(4);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stageDetail, setStageDetail] = useState<string>('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [errorMeta, setErrorMeta] = useState<{
    status: number;
    code: string;
    engine?: string;
    fallbackReason?: string;
  } | null>(null);
  const [errorKind, setErrorKind] = useState<'none' | 'key' | 'quota' | 'timeout' | 'other'>('none');
  const [retryCount, setRetryCount] = useState(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  const handleRetry = useCallback(() => {
    cancelInFlightTranscription();
    setErrorText(null);
    setErrorMeta(null);
    setErrorKind('none');
    setStageDetail('');
    setProgress(4);
    setElapsedSec(0);
    setRetryCount((c) => c + 1);
  }, []);

  const handleCancelAndBack = useCallback(() => {
    activeAbortRef.current?.abort();
    cancelInFlightTranscription();
    setScreen('pick_media');
  }, [setScreen]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    activeAbortRef.current = controller;

    const run = async () => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        const secs = (Date.now() - startedAt) / 1000;
        setElapsedSec(Math.floor(secs));
        // Smooth asymptotic curve up to 94% while API request runs
        const smoothPct = Math.round(94 * (1 - Math.exp(-secs / 18)));
        setProgress((p) => Math.max(p, Math.min(94, smoothPct)));
      }, 250);

      try {
        const isSample =
          !pickedMediaUrl ||
          pickedMediaUrl.startsWith('procedural://') ||
          pickedMediaKind === 'sample';

        if (!isSample) {
          const res = await generateAICaptionsFromMedia({
            sourceUrl: pickedMediaUrl,
            fileName: pickedMediaName || undefined,
            durationHintSec: clips[0]?.sourceDuration || 30,
            language: selectedLanguage,
            autoEmoji: captionStyle.autoEmojiPop,
            wordsPerScene,
            signal: controller.signal,
            onStage: (stage, detail) => {
              if (cancelled) return;
              if (detail) setStageDetail(detail);
              if (stage === 'preparing') setProgress((p) => Math.max(p, 12));
              if (stage === 'uploading') setProgress((p) => Math.max(p, 28));
              if (stage === 'transcribing') setProgress((p) => Math.max(p, 42));
            },
          });
          if (!res.segments || res.segments.length === 0) {
            throw new Error(
              'No vocals or lyrics were detected in this audio. Make sure the file has clear voice or singing, then tap Retry.',
            );
          }
          if (!cancelled) {
            setStageDetail('Building kinetic scenes...');
            setDetectedSpeechStartSec(res.speechStartSec);
            setCaptions(res.segments);
          }
        } else {
          await new Promise((r) => setTimeout(r, 1200));
        }

        clearInterval(timer);
        if (cancelled) return;
        setProgress(100);
        // Never let IndexedDB storage hang block entering the editor
        await Promise.race([
          saveDraftNow(),
          new Promise<void>((resolve) => setTimeout(resolve, 4000)),
        ]);
        setTimeout(() => {
          if (!cancelled) setScreen('editor');
        }, 260);
      } catch (err: unknown) {
        clearInterval(timer);
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Transcription failed. Please tap Retry or upload a different audio.';
        const lower = msg.toLowerCase();
        const status = err instanceof TranscriptionApiError ? err.status : 0;
        const code = err instanceof TranscriptionApiError ? err.code : '';
        const engine = err instanceof TranscriptionApiError ? err.engine : undefined;
        const fallbackReason =
          err instanceof TranscriptionApiError ? err.fallbackReason : undefined;
        setErrorMeta({status, code, engine, fallbackReason});
        if (
          status === 429 ||
          code === 'RESOURCE_EXHAUSTED' ||
          lower.includes('rate limit') ||
          lower.includes('quota')
        ) {
          setErrorKind('quota');
        } else if (
          status === 401 ||
          status === 403 ||
          code === 'API_KEY_INVALID' ||
          code === 'API_KEY_MISSING' ||
          code === 'DEEPGRAM_KEY_MISSING' ||
          code === 'DEEPGRAM_AUTH_ERROR' ||
          code === 'PERMISSION_DENIED' ||
          lower.includes('api key') ||
          lower.includes('deepgram_api_key') ||
          lower.includes('gemini_api_key')
        ) {
          setErrorKind('key');
        } else if (status === 504 || code === 'TIMEOUT' || lower.includes('timed out')) {
          setErrorKind('timeout');
        } else {
          setErrorKind('other');
        }
        // Never silently leave wrong demo lyrics on real uploaded media
        if (pickedMediaKind !== 'sample') {
          setCaptions([]);
        }
        setErrorText(msg);
      }
    };

    run();
    return () => {
      cancelled = true;
      controller.abort();
      cancelInFlightTranscription();
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
    };
  }, [
    retryCount,
    pickedMediaName,
    pickedMediaUrl,
    pickedMediaKind,
    clips,
    selectedLanguage,
    captionStyle.autoEmojiPop,
    wordsPerScene,
    setCaptions,
    setDetectedSpeechStartSec,
    setScreen,
    saveDraftNow,
  ]);

  const safeProgress = Math.min(100, Math.max(0, Math.round(progress)));
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (safeProgress / 100) * circumference;
  const statusIdx = Math.min(
    STATUS_MESSAGES.length - 1,
    Math.floor((safeProgress / 100) * STATUS_MESSAGES.length),
  );

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white text-[#0F172A] px-6 text-center">
      {/* Glowing Electric Violet to Neon Cyan Circular Progress Ring */}
      <div className="relative w-40 h-40 flex items-center justify-center">
        <svg className="w-40 h-40 -rotate-90 relative" viewBox="0 0 136 136">
          <defs>
            <linearGradient id="tfProgressGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
          </defs>
          <circle
            cx="68"
            cy="68"
            r={radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="8"
          />
          <circle
            cx="68"
            cy="68"
            r={radius}
            fill="none"
            stroke="url(#tfProgressGrad)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-150"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-display font-extrabold text-3xl tf-gradient-text tabular-nums">
            {safeProgress}%
          </span>
        </div>
      </div>

      <div className="mt-6 flex items-center justify-center gap-2 text-base font-display font-bold text-[#0F172A]">
        {errorText ? (
          <AlertCircle className="w-4 h-4 text-rose-500" />
        ) : (
          <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
        )}
        <span>{errorText ? 'Needs attention' : 'Generating Kinecutter Magic...'}</span>
      </div>
      <p className="text-xs text-[#64748B] mt-1.5 max-w-xs">
        {errorText
          ? errorKind === 'quota'
            ? `${errorMeta?.engine || 'Transcription'} API rate limit or quota reached`
            : errorKind === 'key'
              ? errorMeta?.engine?.toLowerCase().includes('deepgram') ||
                errorMeta?.code?.startsWith('DEEPGRAM')
                ? 'Deepgram API key missing or invalid (HTTP 401/403)'
                : 'Server API key is missing or invalid'
              : errorKind === 'timeout'
                ? 'Server took too long to respond (timed out)'
                : `Transcription error${errorMeta?.status ? ` (HTTP ${errorMeta.status})` : ''}`
          : stageDetail
            ? stageDetail
            : flowMode === 'auto_captions' && safeProgress < 45
              ? 'Turning speech into word-perfect captions...'
              : STATUS_MESSAGES[statusIdx]}
      </p>
      {!errorText && elapsedSec >= 2 && (
        <p className="text-[11px] font-mono text-[#94A3B8] mt-1.5 tabular-nums">
          {elapsedSec}s elapsed · Usually takes 5–25s (auto-timeout at 65s)
        </p>
      )}
      {!errorText && elapsedSec >= 12 && (
        <div className="mt-5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleRetry}
            className="px-3.5 py-2 rounded-xl bg-[#F5F3FF] border border-[#8B5CF6]/40 text-xs font-semibold text-[#7C3AED] flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={handleCancelAndBack}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs font-semibold text-[#475569] flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {errorText && (
        <div className="mt-6 w-full max-w-sm rounded-2xl bg-[#FFF1F2] border border-rose-200 p-4 space-y-3 text-left">
          {errorMeta && (errorMeta.status > 0 || errorMeta.code || errorMeta.engine) && (
            <div className="text-[11px] font-mono text-rose-900/80">
              {errorMeta.engine || 'deepgram'}
              {errorMeta.status > 0 ? ` · HTTP ${errorMeta.status}` : ''}
              {errorMeta.code ? ` · ${errorMeta.code}` : ''}
            </div>
          )}
          <p className="text-xs text-rose-700 leading-relaxed">{errorText}</p>
          {errorMeta?.fallbackReason && errorMeta.fallbackReason !== errorText && (
            <p className="text-[11px] font-mono text-rose-800/90 leading-relaxed">
              Reason: {errorMeta.fallbackReason}
            </p>
          )}
          {(errorKind === 'key' || errorKind === 'quota') && (
            <p className="text-[11px] text-rose-800/80 leading-relaxed">
              {errorKind === 'quota'
                ? 'Wait a moment and retry, or check your Deepgram usage quota.'
                : 'Add DEEPGRAM_API_KEY in Vercel Settings > Environment Variables (without quotes or "Token " prefix), redeploy, then click Retry.'}
            </p>
          )}
          {errorKind === 'timeout' && (
            <p className="text-[11px] text-rose-800/80 leading-relaxed">
              Tip: Check your internet connection and verify DEEPGRAM_API_KEY is added in Vercel Environment Variables and redeployed.
            </p>
          )}
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={handleRetry}
              className="w-full py-2.5 rounded-xl tf-gradient-bg text-xs font-bold text-white flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Auto-Lyrics</span>
            </button>
            <button
              type="button"
              onClick={handleCancelAndBack}
              className="w-full py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0F172A]"
            >
              Upload Different Audio
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

import React, {useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Film,
  Globe,
  Loader2,
  Music,
  X,
} from 'lucide-react';
import {probeAudioFile} from '../../services/audioTools';
import {saveMediaBlob} from '../../services/indexedDb';
import {SUPPORTED_LANGUAGES} from '../../services/transcription';
import {useEditorStore} from '../../store/useEditorStore';
import {ActiveModalTool} from './HomeScreen';

interface PickMediaScreenProps {
  onOpenToolModal: (tool: ActiveModalTool) => void;
}

const QUICK_LANGUAGES = [
  {label: 'Hinglish', value: 'Hinglish (Hindi -> Roman)'},
  {label: 'Hindi', value: 'Hindi (Devanagari)'},
  {label: 'English', value: 'English'},
];

const ALLOWED_AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba|amr|aiff|aif|wma)$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|mkv|webm|avi|m4v|3gp)$/i;

function isSupportedAudioFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const hasAllowedExt = ALLOWED_AUDIO_EXT_RE.test(file.name);
  const hasVideoExt = VIDEO_EXT_RE.test(file.name);

  if (hasAllowedExt) {
    return true;
  }
  if (hasVideoExt || mime.startsWith('video/')) {
    return false;
  }
  // Do not strictly block unfamiliar audio MIME types (browsers often emit empty or octet-stream)
  if (!mime || mime === 'application/octet-stream' || mime === 'application/ogg' || mime.startsWith('audio/')) {
    return true;
  }
  return false;
}

export const PickMediaScreen: React.FC<PickMediaScreenProps> = () => {
  const flowMode = useEditorStore((s) => s.flowMode);
  const projectId = useEditorStore((s) => s.projectId);
  const selectedLanguage = useEditorStore((s) => s.selectedLanguage);
  const pickedMediaName = useEditorStore((s) => s.pickedMediaName);
  const clips = useEditorStore((s) => s.clips);

  const setScreen = useEditorStore((s) => s.setScreen);
  const setSelectedLanguage = useEditorStore((s) => s.setSelectedLanguage);
  const setPickedMedia = useEditorStore((s) => s.setPickedMedia);

  const inputRef = useRef<HTMLInputElement>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showErrorToast = (msg: string) => {
    setUploadError(msg);
    setToastError(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastError(null);
    }, 5500);
  };

  const isVideoMode = flowMode === 'auto_captions';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setToastError(null);

    if (file.size === 0) {
      showErrorToast(
        isVideoMode
          ? 'This video file is empty (0 bytes). Please select a valid MP4, MOV, MKV, or WebM file.'
          : 'This audio file is empty (0 bytes). Please select a valid MP3, WAV, M4A, AAC, OGG, or FLAC file.',
      );
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    if (!isVideoMode && !isSupportedAudioFile(file)) {
      showErrorToast(
        'Kinetic Typography supports audio files only (MP3, WAV, M4A, AAC, OGG, FLAC). Video files are not allowed here — use Auto Captions for video.',
      );
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    if (isVideoMode && !file.type.startsWith('video/') && !VIDEO_EXT_RE.test(file.name)) {
      showErrorToast('Please select a supported video file (MP4, MOV, MKV, WebM).');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    setLoadingFile(true);
    let url = '';
    try {
      url = URL.createObjectURL(file);

      if (isVideoMode) {
        const meta = await new Promise<{d: number; w: number; h: number}>(
          (resolve, reject) => {
            const v = document.createElement('video');
            let settled = false;
            const timer = setTimeout(() => {
              if (!settled) {
                settled = true;
                resolve({d: 12, w: 1080, h: 1920});
              }
            }, 5000);
            v.preload = 'metadata';
            v.onloadedmetadata = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve({
                d: Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 12,
                w: v.videoWidth || 1080,
                h: v.videoHeight || 1920,
              });
            };
            v.onerror = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              reject(new Error('Could not read video metadata. Try an MP4 or WebM file.'));
            };
            v.src = url;
            v.load();
          },
        );

        try {
          await saveMediaBlob(`clip_vid_${projectId}`, file);
        } catch {
          // Non-fatal: continue with in-memory blob URL even if IndexedDB storage quota is tight
        }

        setPickedMedia({
          name: file.name,
          url,
          kind: 'video',
          duration: meta.d,
          width: meta.w,
          height: meta.h,
        });
      } else {
        const audioInfo = await probeAudioFile(file, url);

        try {
          await saveMediaBlob(`bgm_${projectId}`, file);
        } catch {
          // Non-fatal: continue with in-memory blob URL if IndexedDB quota is exceeded
        }

        setPickedMedia({
          name: file.name,
          url,
          kind: 'audio',
          duration: audioInfo.duration,
          beatMarkers: audioInfo.beatMarkers,
          waveformPeaks: audioInfo.waveformPeaks,
          speechStartSec: audioInfo.speechStartSec,
        });
      }
    } catch (err: unknown) {
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
      showErrorToast(
        err instanceof Error
          ? err.message
          : 'Could not decode this audio file. Please pick a valid MP3, WAV, M4A, AAC, or OGG file.',
      );
    } finally {
      setLoadingFile(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const isHinglish = selectedLanguage.toLowerCase().includes('hinglish');

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F172A]">
      {/* Minimal Header: back + title left, single Samples button right */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setScreen('home')}
              aria-label="Back to Home"
              className="w-9 h-9 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] flex items-center justify-center text-[#0F172A] shrink-0 transition-colors duration-150"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="font-display font-semibold text-base text-[#0F172A] truncate whitespace-nowrap">
              {isVideoMode ? 'Auto Captions' : 'Kinetic Text'}
            </span>
          </div>
        </div>
      </header>

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex-1 flex flex-col">
        {/* Concise Heading */}
        <div className="text-center mb-8">
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
            {isVideoMode ? 'Upload your video' : 'Upload your audio'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1.5">
            {isVideoMode
              ? 'MP4, MOV, MKV, or WebM files'
              : 'MP3, WAV, M4A, AAC, OGG, or FLAC files'}
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={
            isVideoMode
              ? 'video/*'
              : '.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,audio/*'
          }
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Crisp Focused Upload Area */}
        <button
          type="button"
          disabled={loadingFile}
          onClick={() => inputRef.current?.click()}
          className={`w-full rounded-2xl px-6 py-14 flex flex-col items-center justify-center text-center transition-colors duration-150 disabled:opacity-75 ${
            pickedMediaName
              ? 'bg-[#FAF5FF] border border-[#7C3AED]'
              : 'bg-[#F9FAFB] border border-dashed border-[#D1D5DB] hover:border-[#7C3AED] hover:bg-[#F5F3FF]/40'
          }`}
        >
          {loadingFile ? (
            <>
              <div className="w-12 h-12 rounded-xl bg-white border border-[#E5E7EB] text-[#7C3AED] flex items-center justify-center mb-4">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <div className="font-display font-semibold text-base text-[#0F172A]">
                Decoding audio...
              </div>
              <div className="text-xs text-[#6B7280] mt-1">
                Preparing waveform and timing
              </div>
            </>
          ) : pickedMediaName ? (
            <>
              <div className="w-12 h-12 rounded-xl tf-gradient-bg text-white flex items-center justify-center mb-4">
                <Check className="w-6 h-6 stroke-[2.5]" />
              </div>
              <div className="text-sm font-semibold text-[#0F172A] max-w-full truncate px-2">
                {pickedMediaName}
              </div>
              <div className="text-xs text-[#6B7280] mt-1">
                Tap to replace · {(clips[0]?.sourceDuration || 10).toFixed(1)}s ready
              </div>
            </>
          ) : (
            <>
              <div className="w-12 h-12 rounded-xl bg-white border border-[#E5E7EB] text-[#7C3AED] flex items-center justify-center mb-4">
                {isVideoMode ? (
                  <Film className="w-6 h-6" />
                ) : (
                  <Music className="w-6 h-6" />
                )}
              </div>
              <div className="font-display font-semibold text-base text-[#0F172A]">
                {isVideoMode ? 'Choose video file' : 'Choose audio file'}
              </div>
              <div className="text-xs text-[#6B7280] mt-1">
                Processed locally in your browser
              </div>
            </>
          )}
        </button>

        {uploadError && (
          <div
            role="alert"
            className="mt-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed font-medium">{uploadError}</span>
          </div>
        )}

        {/* Language Selection (Clean Segmented Toggle + Flat Dropdown) */}
        <div className="mt-8 pt-8 border-t border-[#E5E7EB] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[#0F172A]">
              Language
            </span>
            <div className="inline-grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F3F4F6] w-full sm:w-auto">

              {QUICK_LANGUAGES.map((lang) => {
                const active = selectedLanguage === lang.value;
                return (
                  <button
                    key={lang.label}
                    type="button"
                    onClick={() => setSelectedLanguage(lang.value)}
                    className={`h-9 px-4 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                        : 'text-[#6B7280] hover:text-[#0F172A] border border-transparent'
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E7EB] bg-white px-3.5 h-11 flex items-center justify-between gap-2.5">
            <Globe className="w-4 h-4 text-[#6B7280] shrink-0" />
            <select
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              aria-label="Select spoken language"
              className="w-full bg-transparent text-sm font-medium text-[#0F172A] outline-none appearance-none cursor-pointer pr-4"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang} value={lang} className="bg-white text-[#0F172A]">
                  {lang}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-[#6B7280] shrink-0 pointer-events-none" />
          </div>

          <p className="text-xs text-[#6B7280]">
            {isHinglish
              ? 'Roman Hinglish output with Devanagari switch inside the editor.'
              : `Exact word-level timing ready for ${selectedLanguage}.`}
          </p>

          <button
            type="button"
            onClick={() => {
              if (!pickedMediaName) {
                inputRef.current?.click();
                return;
              }
              setScreen('style_picker');
            }}
            className={`w-full h-12 rounded-xl font-display font-semibold text-sm flex items-center justify-center gap-2 transition-opacity duration-150 ${
              pickedMediaName
                ? 'tf-gradient-bg text-white hover:opacity-95'
                : 'bg-[#F3F4F6] text-[#374151] hover:bg-[#E5E7EB]'
            }`}
          >
            <span>
              {!pickedMediaName
                ? isVideoMode
                  ? 'Select Video File'
                  : 'Select Audio File'
                : 'Choose Style & Continue'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Floating Toast Error Notification */}
      {toastError && (
        <div
          role="alert"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl bg-rose-600 text-white px-4 py-3 flex items-start gap-2.5 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed font-medium flex-1">{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            aria-label="Dismiss error"
            className="p-0.5 rounded-lg hover:bg-white/15 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

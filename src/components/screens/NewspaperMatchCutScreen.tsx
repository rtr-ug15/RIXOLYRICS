import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Shuffle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  getNewspaperDimensions,
  NewspaperMatchCutConfig,
  NewspaperShape,
  NewspaperSound,
  renderNewspaperMatchCutFrame,
} from '../../utils/newspaperRenderer';
import {playNewspaperSfx} from '../../utils/newspaperSfx';

interface NewspaperMatchCutScreenProps {
  onClose: () => void;
}

const TRY_CHIPS = [
  'Plot twist',
  'Breaking news',
  'Main character',
  'No way',
  'Just wait',
  'Plot armor',
];

const HIGHLIGHT_SWATCHES = [
  {id: 'yellow', hex: '#FDE047', label: 'Yellow'},
  {id: 'pink', hex: '#F9A8D4', label: 'Pink'},
  {id: 'green', hex: '#86EFAC', label: 'Green'},
  {id: 'peach', hex: '#FDBA74', label: 'Peach'},
  {id: 'blue', hex: '#7DD3FC', label: 'Blue'},
];

const SHAPES: NewspaperShape[] = ['9:16', '4:5', '1:1', '16:9'];
const LENGTHS: Array<2 | 3 | 4 | 6> = [2, 3, 4, 6];
const SOUNDS: Array<{id: NewspaperSound; label: string}> = [
  {id: 'paper', label: 'Paper'},
  {id: 'shutter', label: 'Shutter'},
  {id: 'click', label: 'Click'},
  {id: 'pop', label: 'Pop'},
  {id: 'whoosh', label: 'Whoosh'},
  {id: 'none', label: 'None'},
];

function pickPreferredMimeType(): {mimeType: string; ext: 'mp4' | 'webm'} {
  if (typeof MediaRecorder === 'undefined') {
    return {mimeType: 'video/webm', ext: 'webm'};
  }
  const candidates: Array<{mimeType: string; ext: 'mp4' | 'webm'}> = [
    {mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4'},
    {mimeType: 'video/mp4', ext: 'mp4'},
    {mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm'},
    {mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm'},
    {mimeType: 'video/webm', ext: 'webm'},
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return {mimeType: 'video/webm', ext: 'webm'};
}

export const NewspaperMatchCutScreen: React.FC<NewspaperMatchCutScreenProps> = ({
  onClose,
}) => {
  const [config, setConfig] = useState<NewspaperMatchCutConfig>({
    words: '',
    highlightColor: '#FDE047',
    shape: '9:16',
    lengthSec: 3,
    sound: 'paper',
    speedPagesPerSec: 12,
    wordSize: 1.5,
    edgeBlur: 1.0,
    seed: 101,
  });

  const [muted, setMuted] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccessName, setExportSuccessName] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const configRef = useRef(config);
  const mutedRef = useRef(muted);
  const lastPageRef = useRef(-1);

  configRef.current = config;
  mutedRef.current = muted;

  const ensureAudioCtx = useCallback((): AudioContext | null => {
    try {
      if (!audioCtxRef.current) {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
        if (!AudioCtor) return null;
        audioCtxRef.current = new AudioCtor();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const previewSfx = useCallback(
    (sound: NewspaperSound) => {
      if (sound === 'none') return;
      const ctx = ensureAudioCtx();
      if (!ctx) return;
      playNewspaperSfx(ctx, ctx.destination, sound);
    },
    [ensureAudioCtx],
  );

  // Smooth real-time looping preview animation
  useEffect(() => {
    if (exporting) return;
    let raf = 0;
    const startedAt = performance.now();
    lastPageRef.current = -1;

    const tick = (now: number) => {
      const cfg = configRef.current;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const elapsedSec = (now - startedAt) / 1000;
          const totalPages = Math.max(1, Math.round(cfg.lengthSec * cfg.speedPagesPerSec));
          const pageIndex = Math.floor(elapsedSec * cfg.speedPagesPerSec) % totalPages;

          if (pageIndex !== lastPageRef.current) {
            lastPageRef.current = pageIndex;
            const dims = getNewspaperDimensions(cfg.shape, 'preview');
            if (canvas.width !== dims.width || canvas.height !== dims.height) {
              canvas.width = dims.width;
              canvas.height = dims.height;
            }
            renderNewspaperMatchCutFrame(ctx, dims.width, dims.height, pageIndex, cfg);

            if (!mutedRef.current && cfg.sound !== 'none' && audioCtxRef.current?.state === 'running') {
              playNewspaperSfx(audioCtxRef.current, audioCtxRef.current.destination, cfg.sound);
            }
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [exporting]);

  useEffect(() => {
    return () => {
      try {
        audioCtxRef.current?.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    };
  }, []);

  const handleToggleMute = () => {
    if (muted) {
      ensureAudioCtx();
      setMuted(false);
    } else {
      setMuted(true);
    }
  };

  const handleShuffle = () => {
    setConfig((prev) => ({
      ...prev,
      seed: Math.floor(Math.random() * 99999) + 1,
    }));
    lastPageRef.current = -1;
    if (!muted) previewSfx(config.sound);
  };

  const handleExport = async () => {
    if (exporting) return;
    setExportError(null);
    setExportSuccessName(null);
    setExporting(true);
    setExportPct(0);

    try {
      const dims = getNewspaperDimensions(config.shape, 'export');
      const offscreen = document.createElement('canvas');
      offscreen.width = dims.width;
      offscreen.height = dims.height;
      const octx = offscreen.getContext('2d');
      if (!octx) throw new Error('Could not initialize video canvas.');

      // Pre-render first frame cleanly before starting MediaRecorder
      renderNewspaperMatchCutFrame(octx, dims.width, dims.height, 0, config);

      const stream = offscreen.captureStream(30);
      let exportAudioCtx: AudioContext | null = null;
      let destNode: MediaStreamAudioDestinationNode | null = null;

      if (config.sound !== 'none') {
        try {
          const AudioCtor =
            window.AudioContext ||
            (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
          if (AudioCtor) {
            exportAudioCtx = new AudioCtor();
            if (exportAudioCtx.state === 'suspended') {
              await exportAudioCtx.resume();
            }
            destNode = exportAudioCtx.createMediaStreamDestination();
            destNode.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
          }
        } catch {
          // Proceed video-only if audio stream creation fails on older browsers
        }
      }

      const {mimeType, ext} = pickPreferredMimeType();
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: dims.width >= 1080 ? 6_000_000 : 3_500_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType}));
        recorder.onerror = () => reject(new Error('Video recording failed.'));
      });

      recorder.start(100);

      const totalMs = config.lengthSec * 1000;
      const startedAt = performance.now();
      let lastIdx = -1;

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsedMs = now - startedAt;
          const elapsedSec = elapsedMs / 1000;
          const pageIdx = Math.floor(elapsedSec * config.speedPagesPerSec);

          if (pageIdx !== lastIdx) {
            lastIdx = pageIdx;
            renderNewspaperMatchCutFrame(octx, dims.width, dims.height, pageIdx, config);
            if (exportAudioCtx && destNode && config.sound !== 'none') {
              playNewspaperSfx(exportAudioCtx, destNode, config.sound);
            }
          }

          setExportPct(Math.min(99, Math.round((elapsedMs / totalMs) * 100)));

          if (elapsedMs >= totalMs) {
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      const blob = await donePromise;
      setExportPct(100);

      stream.getTracks().forEach((t) => t.stop());
      try {
        await exportAudioCtx?.close();
      } catch {
        // ignore
      }

      const filename = `KineCut_NewspaperMatchCut_${Date.now()}.${ext}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      setExportSuccessName(filename);
      setTimeout(() => setExportSuccessName(null), 4000);
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Export failed. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const previewMaxClass =
    config.shape === '9:16'
      ? 'h-[260px] aspect-[9/16]'
      : config.shape === '4:5'
        ? 'h-[248px] aspect-[4/5]'
        : config.shape === '16:9'
          ? 'w-full max-w-[360px] aspect-[16/9]'
          : 'h-[240px] aspect-square';

  const isCustomColor = !HIGHLIGHT_SWATCHES.some(
    (s) => s.hex.toLowerCase() === config.highlightColor.toLowerCase(),
  );

  return (
    <div className="min-h-screen w-full max-w-md mx-auto overflow-x-hidden flex flex-col bg-[#0B0E0C] text-[#F5F5F0]">
      {/* Dark Studio Top Header */}
      <header className="sticky top-0 z-30 h-14 px-3.5 bg-[#0B0E0C]/95 backdrop-blur-sm border-b border-[#1E2420] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="w-9 h-9 rounded-full bg-[#151A16] border border-[#2A312C] flex items-center justify-center text-[#F5F5F0] hover:border-[#FACC15]/70 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-base leading-tight truncate text-[#FAF9F5]">
              Newspaper Match Cut
            </h1>
            <p className="text-[11px] text-[#9CA39B] truncate">
              Type a word, get a match cut
            </p>
          </div>
        </div>
        <span className="w-2.5 h-2.5 rounded-full bg-[#FACC15] shrink-0" aria-hidden="true" />
      </header>

      {/* Main Scrollable Controls */}
      <div className="flex-1 w-full px-4 pt-4 pb-28 space-y-5 overflow-x-hidden">
        {/* Live Looping Preview Canvas */}
        <div className="w-full flex items-center justify-center">
          <div
            className={`relative rounded-2xl overflow-hidden bg-[#1D1A15] border border-[#2B312C] shadow-lg ${previewMaxClass}`}
          >
            <canvas ref={canvasRef} className="w-full h-full block object-cover" />
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute preview sound' : 'Mute preview sound'}
              className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/55 border border-white/15 backdrop-blur-sm flex items-center justify-center text-white hover:bg-black/75 transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Highlighted Words Input */}
        <div className="space-y-2.5">
          <div className="rounded-2xl bg-[#131714] border border-[#272D28] focus-within:border-[#FACC15] px-4 py-3 transition-colors">
            <input
              type="text"
              value={config.words}
              maxLength={30}
              onChange={(e) => setConfig((prev) => ({...prev, words: e.target.value}))}
              placeholder="Your words"
              className="w-full bg-transparent text-base font-medium text-[#FAF9F5] placeholder-[#6F766E] outline-none"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#7D857C]">
            <span className="font-mono tabular-nums">{config.words.length}/30</span>
          </div>

          {/* Quick-try horizontal chips */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x pb-0.5">
            <span className="text-[11px] text-[#7D857C] shrink-0">Try:</span>
            {TRY_CHIPS.map((chip) => {
              const active = config.words === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setConfig((prev) => ({...prev, words: chip}));
                    if (!muted) previewSfx(config.sound);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                    active
                      ? 'bg-[#FACC15]/15 border-[#FACC15] text-[#FACC15]'
                      : 'bg-[#131714] border-[#262C27] text-[#D7DBD5] hover:border-[#414942]'
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>

        {/* HIGHLIGHT Swatches */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[#7D857C]">
            Highlight
          </div>
          <div className="flex items-center gap-3">
            {HIGHLIGHT_SWATCHES.map((sw) => {
              const active = config.highlightColor.toLowerCase() === sw.hex.toLowerCase();
              return (
                <button
                  key={sw.id}
                  type="button"
                  aria-label={sw.label}
                  onClick={() => setConfig((prev) => ({...prev, highlightColor: sw.hex}))}
                  style={{backgroundColor: sw.hex}}
                  className={`w-10 h-10 rounded-full transition-transform shrink-0 ${
                    active
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0B0E0C] scale-105'
                      : 'opacity-90 hover:opacity-100'
                  }`}
                />
              );
            })}
            <button
              type="button"
              aria-label="Custom highlight color"
              onClick={() => colorInputRef.current?.click()}
              className={`w-10 h-10 rounded-full bg-[#151A16] border flex flex-col items-center justify-center shrink-0 transition-all ${
                isCustomColor
                  ? 'border-[#FACC15] ring-2 ring-white ring-offset-2 ring-offset-[#0B0E0C]'
                  : 'border-[#2E352F] hover:border-[#555E56]'
              }`}
            >
              <span className="text-xs font-bold leading-none text-[#FAF9F5]">A</span>
              <span
                className="w-4 h-0.5 rounded-full mt-0.5"
                style={{backgroundColor: isCustomColor ? config.highlightColor : '#EF4444'}}
              />
            </button>
            <input
              ref={colorInputRef}
              type="color"
              value={config.highlightColor}
              onChange={(e) => setConfig((prev) => ({...prev, highlightColor: e.target.value}))}
              className="hidden"
            />
          </div>
        </div>

        {/* SHAPE Selector */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[#7D857C]">
            Shape
          </div>
          <div className="flex items-center gap-2">
            {SHAPES.map((s) => {
              const active = config.shape === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setConfig((prev) => ({...prev, shape: s}))}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors border ${
                    active
                      ? 'bg-[#FACC15] border-[#FACC15] text-[#0B0E0C]'
                      : 'bg-[#131714] border-[#262C27] text-[#E5E7E3] hover:border-[#404841]'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        {/* LENGTH Selector */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[#7D857C]">
            Length
          </div>
          <div className="flex items-center gap-2">
            {LENGTHS.map((len) => {
              const active = config.lengthSec === len;
              return (
                <button
                  key={len}
                  type="button"
                  onClick={() => setConfig((prev) => ({...prev, lengthSec: len}))}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors border ${
                    active
                      ? 'bg-[#FACC15] border-[#FACC15] text-[#0B0E0C]'
                      : 'bg-[#131714] border-[#262C27] text-[#E5E7E3] hover:border-[#404841]'
                  }`}
                >
                  {len} s
                </button>
              );
            })}
          </div>
        </div>

        {/* SOUND Selector */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-widest text-[#7D857C]">
            Sound
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x pb-0.5">
            {SOUNDS.map((snd) => {
              const active = config.sound === snd.id;
              return (
                <button
                  key={snd.id}
                  type="button"
                  onClick={() => {
                    setConfig((prev) => ({...prev, sound: snd.id}));
                    if (snd.id !== 'none') {
                      ensureAudioCtx();
                      setMuted(false);
                      previewSfx(snd.id);
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors border ${
                    active
                      ? 'bg-[#FACC15] border-[#FACC15] text-[#0B0E0C]'
                      : 'bg-[#131714] border-[#262C27] text-[#E5E7E3] hover:border-[#404841]'
                  }`}
                >
                  {snd.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Advanced Accordion */}
        <div className="rounded-2xl bg-[#131714] border border-[#262C27] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-[#F5F5F0]"
          >
            <span>Advanced</span>
            {showAdvanced ? (
              <ChevronUp className="w-4 h-4 text-[#9CA39B]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#9CA39B]" />
            )}
          </button>

          {showAdvanced && (
            <div className="px-4 pb-4 pt-1 space-y-4 border-t border-[#202621]">
              {/* Speed */}
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#E5E7E3]">Speed</span>
                  <span className="font-mono text-[#9CA39B]">
                    {config.speedPagesPerSec} pages a second
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={24}
                  step={1}
                  value={config.speedPagesPerSec}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      speedPagesPerSec: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#FACC15]"
                />
              </label>

              {/* Word size */}
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#E5E7E3]">Word size</span>
                  <span className="font-mono text-[#9CA39B]">
                    {config.wordSize.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={2.5}
                  step={0.1}
                  value={config.wordSize}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      wordSize: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#FACC15]"
                />
              </label>

              {/* Edge blur */}
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#E5E7E3]">Edge blur</span>
                  <span className="font-mono text-[#9CA39B]">
                    {config.edgeBlur.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.6}
                  step={0.1}
                  value={config.edgeBlur}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      edgeBlur: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#FACC15]"
                />
              </label>
            </div>
          )}
        </div>

        {exportError && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
            {exportError}
          </div>
        )}
        {exportSuccessName && (
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200">
            Saved: {exportSuccessName}
          </div>
        )}
      </div>

      {/* Sticky Bottom Action Bar: Shuffle + Export */}
      <div className="sticky bottom-0 z-30 w-full bg-[#0B0E0C]/95 backdrop-blur-sm border-t border-[#1E2420] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleShuffle}
          disabled={exporting}
          className="h-12 px-5 rounded-full bg-[#191F1B] border border-[#2D342E] text-sm font-bold text-[#FAF9F5] flex items-center justify-center gap-1.5 hover:border-[#FACC15]/60 disabled:opacity-50 shrink-0"
        >
          <Shuffle className="w-4 h-4" />
          <span>Shuffle</span>
        </button>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="flex-1 h-12 rounded-full bg-[#FACC15] text-[#0B0E0C] font-display font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-[#FDE047] active:scale-[0.99] transition-all disabled:opacity-75"
        >
          {exporting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Exporting {exportPct}%</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Export</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

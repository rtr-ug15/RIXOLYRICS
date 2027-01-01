import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Download,
  Loader2,
  Pause,
  Plane,
  Play,
} from 'lucide-react';
import {
  DEFAULT_FLIGHT_MAP_CONFIG,
  FlightMapAspect,
  FlightMapConfig,
  FlightMapTheme,
  getFlightMapDimensions,
  haversineDistanceKm,
  renderFlightMapFrame,
  WORLD_CITIES,
} from '../../utils/flightMapRenderer';

interface FlightMapScreenProps {
  onClose: () => void;
}

const ROUTE_COLORS = ['#D94646', '#FACC15', '#38BDF8', '#22C55E', '#A855F7', '#F97316'];

const THEME_OPTIONS: Array<{id: FlightMapTheme; label: string; swatch: string}> = [
  {id: 'vintage_atlas', label: 'Vintage Atlas', swatch: '#E8DEC7'},
  {id: 'dark_radar', label: 'Dark Radar', swatch: '#071620'},
  {id: 'ocean_blue', label: 'Ocean Blue', swatch: '#0C4A6E'},
  {id: 'minimal_ivory', label: 'Minimal Ivory', swatch: '#F8FAFC'},
];

const ASPECT_OPTIONS: FlightMapAspect[] = ['9:16', '4:5', '1:1', '16:9'];
const DURATION_OPTIONS = [3, 4, 6, 8];

export const FlightMapScreen: React.FC<FlightMapScreenProps> = ({onClose}) => {
  const [config, setConfig] = useState<FlightMapConfig>(DEFAULT_FLIGHT_MAP_CONFIG);
  const [playing, setPlaying] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [exportedExt, setExportedExt] = useState<'mp4' | 'webm'>('webm');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef(0);

  const dims = useMemo(
    () => getFlightMapDimensions(config.aspect, 'preview'),
    [config.aspect],
  );

  const distanceInfo = useMemo(() => {
    const a = WORLD_CITIES.find((c) => c.code === config.fromCode) || WORLD_CITIES[0];
    const b = WORLD_CITIES.find((c) => c.code === config.toCode) || WORLD_CITIES[16];
    const km = haversineDistanceKm(a, b);
    const val = config.unit === 'mi' ? Math.round(km * 0.621371) : km;
    return `${val.toLocaleString()} ${config.unit}`;
  }, [config.fromCode, config.toCode, config.unit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      if (playing && !exporting) {
        progressRef.current =
          (progressRef.current + dtSec / Math.max(1.5, config.durationSec)) % 1;
      }
      renderFlightMapFrame(ctx, dims.width, dims.height, progressRef.current, config);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [config, dims.height, dims.width, exporting, playing]);

  const handleSwap = () => {
    setConfig((prev) => ({
      ...prev,
      fromCode: prev.toCode,
      toCode: prev.fromCode,
    }));
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportPct(0);
    setExportError(null);
    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
      setExportedUrl(null);
    }

    try {
      const expDims = getFlightMapDimensions(config.aspect, 'export');
      const offscreen = document.createElement('canvas');
      offscreen.width = expDims.width;
      offscreen.height = expDims.height;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Canvas export context unavailable on this browser.');

      if (typeof offscreen.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        throw new Error('Video recording is not supported on this browser.');
      }

      const fps = 30;
      const stream = offscreen.captureStream(fps);
      const mimeCandidates = [
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      const mimeType =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const ext: 'mp4' | 'webm' = mimeType.includes('mp4') ? 'mp4' : 'webm';

      const recorder = mimeType
        ? new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 3_500_000})
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => resolve(new Blob(chunks, {type: mimeType || 'video/webm'}));
        recorder.onerror = () => reject(new Error('Failed while recording Flight Map video.'));
      });

      recorder.start(100);
      const durationMs = config.durationSec * 1000;
      const startTs = performance.now();

      await new Promise<void>((resolve) => {
        const frameLoop = () => {
          const elapsed = performance.now() - startTs;
          const p = Math.min(1, elapsed / durationMs);
          renderFlightMapFrame(ctx, expDims.width, expDims.height, p, config);
          setExportPct(Math.round(p * 100));
          if (elapsed < durationMs) {
            requestAnimationFrame(frameLoop);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(frameLoop);
      });

      await new Promise((r) => setTimeout(r, 120));
      recorder.stop();
      const blob = await donePromise;
      stream.getTracks().forEach((t) => t.stop());

      const url = URL.createObjectURL(blob);
      setExportedExt(ext);
      setExportedUrl(url);

      const a = document.createElement('a');
      a.href = url;
      a.download = `kinecutter_flight_${config.fromCode}_${config.toCode}.${ext}`;
      a.click();
    } catch (err: unknown) {
      setExportError(
        err instanceof Error ? err.message : 'Could not export Flight Map video.',
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-md lg:max-w-5xl mx-auto overflow-x-clip box-border bg-[#07131A] text-white flex flex-col">
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-50 h-14 px-3.5 bg-[#07131A]/95 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="w-9 h-9 rounded-full border border-white/15 bg-white/5 flex items-center justify-center text-white shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-base leading-tight truncate flex items-center gap-1.5">
              <Plane className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span>Flight Map</span>
            </h1>
            <p className="text-[11px] text-white/60 truncate">
              {config.fromCode} → {config.toCode} · {distanceInfo}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPlaying((v) => !v)}
          aria-label={playing ? 'Pause' : 'Play'}
          className="w-9 h-9 rounded-full border border-white/15 bg-white/5 flex items-center justify-center text-white shrink-0"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 pb-28">
        {/* Live Preview Canvas */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div className="w-full rounded-2xl overflow-hidden border border-white/10 bg-black flex items-center justify-center max-h-[340px] lg:max-h-[520px] shadow-xl">
            <canvas
              ref={canvasRef}
              width={dims.width}
              height={dims.height}
              className="max-h-[336px] lg:max-h-[516px] max-w-full w-auto h-auto object-contain"
            />
          </div>
        </div>

        {/* Controls */}
        <div className="lg:col-span-7 space-y-4 text-xs">
          {/* Cities Selector */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-white/55">
              Route
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
              <label className="space-y-1 min-w-0">
                <span className="text-[11px] text-white/60 block">From</span>
                <select
                  value={config.fromCode}
                  onChange={(e) => setConfig((p) => ({...p, fromCode: e.target.value}))}
                  className="w-full h-10 rounded-xl bg-[#0D1E28] border border-white/15 px-2.5 text-white text-xs outline-none"
                >
                  {WORLD_CITIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-[#0D1E28]">
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={handleSwap}
                aria-label="Swap cities"
                className="w-10 h-10 rounded-xl border border-white/15 bg-white/5 flex items-center justify-center text-[#38BDF8] hover:bg-white/10 shrink-0"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>

              <label className="space-y-1 min-w-0">
                <span className="text-[11px] text-white/60 block">To</span>
                <select
                  value={config.toCode}
                  onChange={(e) => setConfig((p) => ({...p, toCode: e.target.value}))}
                  className="w-full h-10 rounded-xl bg-[#0D1E28] border border-white/15 px-2.5 text-white text-xs outline-none"
                >
                  {WORLD_CITIES.map((c) => (
                    <option key={c.code} value={c.code} className="bg-[#0D1E28]">
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <input
              type="text"
              value={config.titleText}
              onChange={(e) => setConfig((p) => ({...p, titleText: e.target.value}))}
              maxLength={32}
              placeholder="Optional title banner (e.g. Summer Trip 2026)"
              className="w-full h-10 rounded-xl bg-[#0D1E28] border border-white/15 px-3 text-white placeholder:text-white/35 text-xs outline-none"
            />
          </div>

          {/* Theme & Route Color */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-white/55">
              Map Style
            </div>
            <div className="grid grid-cols-2 gap-2">
              {THEME_OPTIONS.map((t) => {
                const active = config.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setConfig((p) => ({...p, theme: t.id}))}
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-left transition-colors ${
                      active
                        ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-white'
                        : 'border-white/10 bg-[#0D1E28] text-white/75'
                    }`}
                  >
                    <span
                      style={{backgroundColor: t.swatch}}
                      className="w-5 h-5 rounded-md border border-white/25 shrink-0"
                    />
                    <span className="font-semibold text-xs truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              {ROUTE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setConfig((p) => ({...p, routeColor: c}))}
                  aria-label={`Route color ${c}`}
                  style={{backgroundColor: c}}
                  className={`w-8 h-8 rounded-full border-2 transition-transform ${
                    config.routeColor === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Aspect, Duration & Options */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-white/55">
                  Shape
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ASPECT_OPTIONS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setConfig((p) => ({...p, aspect: a}))}
                      className={`py-2 rounded-lg font-bold text-xs border ${
                        config.aspect === a
                          ? 'bg-[#38BDF8] border-[#38BDF8] text-[#07131A]'
                          : 'bg-[#0D1E28] border-white/10 text-white/75'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-white/55">
                  Length
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DURATION_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setConfig((p) => ({...p, durationSec: sec}))}
                      className={`py-2 rounded-lg font-bold text-xs border ${
                        config.durationSec === sec
                          ? 'bg-[#38BDF8] border-[#38BDF8] text-[#07131A]'
                          : 'bg-[#0D1E28] border-white/10 text-white/75'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfig((p) => ({...p, showDistance: !p.showDistance}))}
                className={`px-3 py-1.5 rounded-lg font-semibold border ${
                  config.showDistance
                    ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#BAE6FD]'
                    : 'border-white/10 bg-[#0D1E28] text-white/60'
                }`}
              >
                Distance Card
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfig((p) => ({...p, unit: p.unit === 'km' ? 'mi' : 'km'}))
                }
                className="px-3 py-1.5 rounded-lg font-semibold border border-white/10 bg-[#0D1E28] text-white/85 uppercase"
              >
                Unit: {config.unit}
              </button>
              <button
                type="button"
                onClick={() => setConfig((p) => ({...p, cameraFollow: !p.cameraFollow}))}
                className={`px-3 py-1.5 rounded-lg font-semibold border ${
                  config.cameraFollow
                    ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#BAE6FD]'
                    : 'border-white/10 bg-[#0D1E28] text-white/60'
                }`}
              >
                Camera Follow
              </button>
            </div>
          </div>

          {exportError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 p-3 text-rose-200 text-xs">
              {exportError}
            </div>
          )}

          {exportedUrl && (
            <a
              href={exportedUrl}
              download={`kinecutter_flight_${config.fromCode}_${config.toCode}.${exportedExt}`}
              className="w-full py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download {exportedExt.toUpperCase()} Again</span>
            </a>
          )}
        </div>
      </div>

      {/* Sticky Bottom Export Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-50 bg-[#07131A]/95 border-t border-white/10 px-4 py-3">
        <div className="max-w-md lg:max-w-5xl mx-auto">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="w-full h-12 rounded-2xl bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-60 text-[#07131A] font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {exporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Exporting {exportPct}%...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Export Flight Map Video</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

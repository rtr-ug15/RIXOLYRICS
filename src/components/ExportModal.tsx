import React, {useState} from 'react';
import {CheckCircle2, Download, Film, Loader2, PencilLine, X} from 'lucide-react';
import {exportProjectVideo} from '../services/exportEngine';
import {useEditorStore} from '../store/useEditorStore';
import {ExportProgressState} from '../types/editor';
import {getExportDimensions} from '../utils/canvasRenderer';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({open, onClose}) => {
  const projectTitle = useEditorStore((s) => s.projectTitle);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const scriptMode = useEditorStore((s) => s.scriptMode);
  const clips = useEditorStore((s) => s.clips);
  const captions = useEditorStore((s) => s.captions);
  const captionStyle = useEditorStore((s) => s.captionStyle);
  const effects = useEditorStore((s) => s.effects);
  const stickers = useEditorStore((s) => s.stickers);
  const audio = useEditorStore((s) => s.audio);
  const getDuration = useEditorStore((s) => s.getDuration);
  const updateSceneLyricsLine = useEditorStore((s) => s.updateSceneLyricsLine);

  const [draftLines, setDraftLines] = useState<Record<string, string>>({});
  const [exportState, setExportState] = useState<ExportProgressState>({
    status: 'idle',
    progress: 0,
    message: '',
    outputUrl: null,
    outputFilename: null,
    usedFallbackWebm: false,
  });

  if (!open) return null;

  const isRendering =
    exportState.status === 'rendering_frames' ||
    exportState.status === 'transcoding_mp4';

  const dims = getExportDimensions(aspectRatio, '1080p');

  const flushDrafts = () => {
    Object.entries(draftLines).forEach(([capId, text]) => {
      if (text.trim()) {
        updateSceneLyricsLine(capId, text, scriptMode);
      }
    });
  };

  const handleStartExport = async () => {
    flushDrafts();
    const latestCaptions = useEditorStore.getState().captions;
    setExportState({
      status: 'rendering_frames',
      progress: 2,
      message: 'Preparing 1080p Full HD render engine...',
      outputUrl: null,
      outputFilename: null,
      usedFallbackWebm: false,
    });

    try {
      const result = await exportProjectVideo({
        projectTitle,
        aspectRatio,
        scriptMode,
        clips,
        captions: latestCaptions,
        captionStyle,
        effects,
        stickers,
        audio,
        duration: getDuration(),
        resolution: '1080p',
        fps: 30,
        preferMp4: true,
        onProgress: (progress, message, stage) => {
          const safePct = Number.isFinite(progress)
            ? Math.min(100, Math.max(0, Math.round(progress)))
            : 0;
          setExportState((prev) => ({
            ...prev,
            status: stage,
            progress: safePct,
            message,
          }));
        },
      });

      setExportState({
        status: 'complete',
        progress: 100,
        message: result.usedFallbackWebm
          ? 'Saved high-bitrate WebM (browser fallback).'
          : '1080p MP4 ready! Download started.',
        outputUrl: result.url,
        outputFilename: result.filename,
        usedFallbackWebm: result.usedFallbackWebm,
      });

      try {
        const a = document.createElement('a');
        a.href = result.url;
        a.download = result.filename || 'kinecutter_1080p.mp4';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 500);
      } catch {
        // Download anchor shown below if automatic trigger is blocked
      }
    } catch (err: unknown) {
      setExportState({
        status: 'error',
        progress: 0,
        message: err instanceof Error ? err.message : 'Failed to render video.',
        outputUrl: null,
        outputFilename: null,
        usedFallbackWebm: false,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Export Video"
      onClick={() => !isRendering && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white border border-[#E5E7EB] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg tf-gradient-bg text-white flex items-center justify-center">
              <Film className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-[#0F172A] leading-tight">
                Export Video
              </h2>
              <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
                1080p Full HD ({dims.width}×{dims.height}) · 30fps · 9 Mbps MP4
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isRendering}
            aria-label="Close export sheet"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] disabled:opacity-30"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {captions.length > 0 && (
            <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[#E5E7EB] bg-white flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                  <PencilLine className="w-3.5 h-3.5 text-[#DB2777]" />
                  <span>Edit Lyrics</span>
                </span>
                <span className="text-[11px] text-[#64748B]">
                  Tap any line to fix spelling
                </span>
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-[#E5E7EB]">
                {captions.map((cap, idx) => {
                  const storeValue =
                    scriptMode === 'devanagari' ? cap.devanagariText : cap.hinglishText;
                  const value =
                    draftLines[cap.id] !== undefined ? draftLines[cap.id] : storeValue;
                  const timeLabel = `${(cap.startTimeMs ? cap.startTimeMs / 1000 : cap.start).toFixed(1)}s`;
                  return (
                    <div
                      key={cap.id}
                      className="px-3 py-2 bg-white flex items-center gap-2.5"
                    >
                      <span className="text-[11px] font-mono text-[#94A3B8] tabular-nums w-10 shrink-0">
                        #{idx + 1} {timeLabel}
                      </span>
                      <input
                        type="text"
                        disabled={isRendering}
                        value={value}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setDraftLines((prev) => ({...prev, [cap.id]: nextVal}));
                          if (nextVal.trim() && !/\s$/.test(nextVal)) {
                            updateSceneLyricsLine(cap.id, nextVal, scriptMode);
                          }
                        }}
                        onBlur={() => {
                          const draft = draftLines[cap.id];
                          if (draft !== undefined) {
                            if (draft.trim()) {
                              updateSceneLyricsLine(cap.id, draft, scriptMode);
                            }
                            setDraftLines((prev) => {
                              const copy = {...prev};
                              delete copy[cap.id];
                              return copy;
                            });
                          }
                        }}
                        placeholder="Enter lyrics line..."
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 text-xs text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#DB2777] disabled:opacity-60"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {exportState.status !== 'idle' && (
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#0F172A] font-semibold flex items-center gap-2 truncate">
                  {isRendering && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#DB2777]" />
                  )}
                  {exportState.status === 'complete' && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#06B6D4]" />
                  )}
                  <span className="truncate">{exportState.message}</span>
                </span>
                <span className="font-mono tabular-nums text-[#7C3AED] font-bold">
                  {Math.min(100, Math.max(0, Math.round(exportState.progress || 0)))}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                <div
                  style={{
                    width: `${Math.min(100, Math.max(0, Math.round(exportState.progress || 0)))}%`,
                  }}
                  className={`h-full transition-all duration-200 ${
                    exportState.status === 'error'
                      ? 'bg-rose-500'
                      : 'tf-gradient-bg'
                  }`}
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-[#E5E7EB] bg-white shrink-0">
          {exportState.status === 'complete' && exportState.outputUrl ? (
            <a
              href={exportState.outputUrl}
              download={exportState.outputFilename || 'kinecutter_1080p.mp4'}
              className="w-full min-h-[46px] py-3 rounded-xl tf-gradient-bg text-white font-display font-bold text-sm flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download {exportState.outputFilename}</span>
            </a>
          ) : (
            <button
              type="button"
              disabled={isRendering}
              onClick={handleStartExport}
              className="w-full min-h-[46px] py-3 rounded-xl tf-gradient-bg disabled:opacity-50 text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-opacity duration-150"
            >
              <Download className="w-4 h-4" />
              <span>{isRendering ? 'Exporting 1080p MP4...' : 'Export Video'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

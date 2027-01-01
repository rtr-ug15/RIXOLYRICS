import React, {useEffect} from 'react';
import {ArrowLeft, ArrowRight, Check} from 'lucide-react';
import {ensureGoogleFontLoaded} from '../../data/googleFonts';
import {KINECUT_STYLE_PRESETS} from '../../data/kinecutPresets';
import {useEditorStore} from '../../store/useEditorStore';
import {AspectRatio} from '../../types/editor';

const RATIO_OPTIONS: Array<{id: AspectRatio; label: string; hint: string}> = [
  {id: '16:9', label: '16:9 Rectangle', hint: 'Landscape (Recommended)'},
  {id: '9:16', label: '9:16 Vertical', hint: 'Reels / Shorts'},
  {id: '1:1', label: '1:1 Square', hint: 'Post'},
];

export const StylePickerScreen: React.FC = () => {
  const captionStyle = useEditorStore((s) => s.captionStyle);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const applyStylePreset = useEditorStore((s) => s.applyStylePreset);
  const updateCaptionStyle = useEditorStore((s) => s.updateCaptionStyle);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setScreen = useEditorStore((s) => s.setScreen);

  useEffect(() => {
    window.scrollTo({top: 0, behavior: 'smooth'});
    KINECUT_STYLE_PRESETS.forEach((p) => {
      if (p.config.fontFamily) {
        ensureGoogleFontLoaded(p.config.fontFamily);
      }
    });
    if (!captionStyle.presetId) {
      applyStylePreset('editorial_shayari');
    }
  }, [applyStylePreset, captionStyle.presetId]);

  return (
    <div className="min-h-screen w-full max-w-md lg:max-w-3xl mx-auto overflow-x-hidden flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB]">
        <div className="w-full px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setScreen('pick_media')}
              aria-label="Back"
              className="w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F172A] hover:border-[#8B5CF6]/60 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-[#0F172A] leading-tight truncate">
                Select Video Style
              </h2>
              <p className="text-[11px] text-[#64748B] truncate">
                Set style &amp; frame size before generating
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={captionStyle.autoEmojiPop}
            onClick={() =>
              updateCaptionStyle({
                autoEmojiPop: !captionStyle.autoEmojiPop,
                autoEmojiLevel: !captionStyle.autoEmojiPop ? 'few' : 'off',
              })
            }
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
              captionStyle.autoEmojiPop
                ? 'bg-[#F5F3FF] border-[#8B5CF6] text-[#7C3AED]'
                : 'bg-white border-[#E2E8F0] text-[#475569]'
            }`}
          >
            <span>Emojis</span>
            <span
              className={`w-7 h-3.5 rounded-full p-0.5 flex items-center transition-colors ${
                captionStyle.autoEmojiPop ? 'tf-gradient-bg justify-end' : 'bg-[#CBD5E1] justify-start'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        </div>
      </header>

      <div className="w-full px-3.5 sm:px-6 py-6 pb-24 flex-1 space-y-6">
        {/* Video Frame Ratio (16:9 Rectangle Default) */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
            Video Frame Size
          </div>
          <div className="grid grid-cols-3 gap-2">
            {RATIO_OPTIONS.map((opt) => {
              const active = aspectRatio === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAspectRatio(opt.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    active
                      ? 'bg-[#F5F3FF] border-[#7C3AED] ring-1 ring-[#7C3AED]'
                      : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
                  }`}
                >
                  <div className="text-xs font-bold text-[#0F172A]">{opt.label}</div>
                  <div className="text-[10px] text-[#64748B] mt-0.5">{opt.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selectable Style Presets */}
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
            Choose Style
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {KINECUT_STYLE_PRESETS.map((preset) => {
              const selected = captionStyle.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyStylePreset(preset.id)}
                  className={`rounded-2xl overflow-hidden border text-left transition-all bg-white ${
                    selected
                      ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30'
                      : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
                  }`}
                >
                  <div
                    style={{backgroundColor: preset.cardBg}}
                    className={`relative aspect-video overflow-hidden px-5 py-4 flex flex-col items-center justify-center text-center ${
                      preset.id === 'editorial_shayari'
                        ? 'bg-gradient-to-br from-[#FFF5F8] via-[#FDECF2] to-[#FCE7F3]'
                        : ''
                    }`}
                  >
                    {preset.id === 'editorial_shayari' && (
                      <>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-6 -left-6 w-24 h-24 rounded-full bg-[#F472B6]/25 blur-xl"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute -bottom-8 -right-4 w-28 h-28 rounded-full bg-[#EC4899]/20 blur-2xl"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute top-4 right-8 w-10 h-10 rounded-full bg-[#FBCFE8]/65 border border-white/70 blur-[2px]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-5 left-10 w-8 h-8 rounded-full bg-[#F9A8D4]/45 border border-white/60 blur-[1.5px]"
                        />
                      </>
                    )}
                    {preset.id === 'kinecut_ivory' && (
                      <>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute top-4 left-8 w-6 h-6 rounded-full bg-[#B8B2A6]/20 blur-[3px]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-5 right-10 w-7 h-7 rounded-full bg-[#B8B2A6]/20 blur-[4px]"
                        />
                      </>
                    )}
                    <div
                      className={`relative z-10 flex flex-col justify-center gap-0.5 w-full ${
                        preset.id === 'stanza_staircase' ? 'items-stretch px-2' : 'items-center text-center'
                      }`}
                    >
                      {preset.previewLines.map((line, idx) => {
                        const stairAlign =
                          preset.id !== 'stanza_staircase'
                            ? ''
                            : idx === 0
                              ? 'text-left pl-1'
                              : idx === 1
                                ? 'text-center -translate-x-2'
                                : idx === 2
                                  ? 'text-center translate-x-2'
                                  : 'text-right pr-1';
                        return (
                          <React.Fragment key={idx}>
                            <span
                              style={{
                                fontFamily: `"${line.fontFamily}", sans-serif`,
                                color: line.color,
                              }}
                              className={`leading-tight block ${line.sizeClass || 'text-sm'} ${
                                line.italic ? 'italic' : ''
                              } ${line.uppercase ? 'uppercase' : ''} ${stairAlign}`}
                            >
                              {line.text}
                            </span>
                            {line.uppercase && preset.id === 'editorial_shayari' && (
                              <span
                                aria-hidden="true"
                                className="block w-20 h-[2px] rounded-full bg-gradient-to-r from-[#BE0E54]/15 via-[#DB2777] to-[#BE0E54]/15 my-0.5"
                              />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F5F3FF]">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#0F172A] truncate">
                        {preset.name}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        {preset.subtitle}
                      </div>
                    </div>
                    {selected && (
                      <span className="w-5 h-5 rounded-full tf-gradient-bg text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-30 w-full bg-white/95 backdrop-blur-sm border-t border-[#E5E7EB] px-3.5 sm:px-6 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => {
            applyStylePreset(captionStyle.presetId || 'kinecut_ivory');
            setScreen('generating');
          }}
          className="w-full h-11 rounded-xl tf-gradient-bg text-white font-display font-bold text-sm flex items-center justify-center gap-2 shadow-sm hover:opacity-95 active:scale-[0.99] transition-all"
        >
          <span className="truncate">Generate {captionStyle.presetName || 'KineCut'} Video</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </div>
    </div>
  );
};

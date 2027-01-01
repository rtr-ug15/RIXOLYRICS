import React from 'react';
import {
  ArrowRight,
  AudioLines,
  Captions,
  FileImage,
  FileText,
  FolderOpen,
  Info,
  Mic,
  Newspaper,
  Plane,
  Scissors,
  Settings,
  Type,
} from 'lucide-react';
import {useEditorStore} from '../../store/useEditorStore';

export type ActiveModalTool =
  | null
  | 'script_to_video'
  | 'text_to_voice'
  | 'viral_effects'
  | 'audio_editor'
  | 'bg_remover'
  | 'image_pdf_tools'
  | 'drafts'
  | 'tutorials'
  | 'privacy_licenses'
  | 'settings'
  | 'templates';

interface HomeScreenProps {
  onOpenToolModal: (tool: ActiveModalTool) => void;
  onOpenNewspaperStudio?: () => void;
  onOpenFlightMapStudio?: () => void;
}

interface ToolItem {
  id: string;
  title: string;
  description: string;
  icon: React.FC<{className?: string}>;
  onClick: () => void;
  fullWidth?: boolean;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onOpenToolModal,
  onOpenNewspaperStudio,
  onOpenFlightMapStudio,
}) => {
  const startToolFlow = useEditorStore((s) => s.startToolFlow);

  const tools: ToolItem[] = [
    {
      id: 'kinetic_typography',
      title: 'Kinetic Text',
      description: 'Animated lyrics from audio',
      icon: Type,
      onClick: () => startToolFlow('kinetic_typography'),
    },
    {
      id: 'auto_captions',
      title: 'Auto Captions',
      description: 'Word-level video subtitles',
      icon: Captions,
      onClick: () => startToolFlow('auto_captions'),
    },
    {
      id: 'script_to_video',
      title: 'Script to Video',
      description: 'Voice and timed scenes',
      icon: FileText,
      onClick: () => onOpenToolModal('script_to_video'),
    },
    {
      id: 'text_to_voice',
      title: 'AI Voice',
      description: 'Natural speech from text',
      icon: Mic,
      onClick: () => onOpenToolModal('text_to_voice'),
    },
    {
      id: 'newspaper_match_cut',
      title: 'Newspaper Match Cut',
      description: 'Type a word, get a match cut',
      icon: Newspaper,
      onClick: () =>
        onOpenNewspaperStudio
          ? onOpenNewspaperStudio()
          : onOpenToolModal('viral_effects'),
    },
    {
      id: 'flight_map',
      title: 'Flight Map',
      description: 'Animated travel route maps',
      icon: Plane,
      onClick: () =>
        onOpenFlightMapStudio
          ? onOpenFlightMapStudio()
          : onOpenToolModal('viral_effects'),
    },
    {
      id: 'audio_editor',
      title: 'Audio Studio',
      description: 'Trim, merge, and convert',
      icon: AudioLines,
      onClick: () => onOpenToolModal('audio_editor'),
    },
    {
      id: 'bg_remover',
      title: 'Bg Remover',
      description: 'Remove image or video backgrounds',
      icon: Scissors,
      onClick: () => onOpenToolModal('bg_remover'),
    },
    {
      id: 'image_pdf_tools',
      title: 'Image & PDF Tools',
      description: 'Compress images and merge into PDF',
      icon: FileImage,
      onClick: () => onOpenToolModal('image_pdf_tools'),
    },
  ];

  return (
    <div className="min-h-screen w-full flex flex-col bg-white text-[#0F172A]">
      {/* Minimal Header: brand left, single clean Guide button right */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="w-8 h-8 rounded-lg tf-gradient-bg flex items-center justify-center shrink-0">
              <span className="font-display font-bold text-xs text-white tracking-tight">
                KC
              </span>
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-[#0F172A] whitespace-nowrap">
              Kinecutter
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenToolModal('drafts')}
              aria-label="Saved Projects"
              title="Saved Projects"
              className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-sm font-medium text-[#374151] inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-4 h-4 text-[#6B7280]" />
              <span className="hidden sm:inline">Drafts</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenToolModal('settings')}
              aria-label="Settings"
              title="Settings"
              className="h-9 w-9 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] inline-flex items-center justify-center transition-colors duration-150 shrink-0"
            >
              <Settings className="w-4 h-4 text-[#6B7280]" />
            </button>
            <button
              type="button"
              onClick={() => onOpenToolModal('tutorials')}
              aria-label="Guide"
              className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-sm font-medium text-[#374151] inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <Info className="w-4 h-4 text-[#6B7280]" />
              <span className="hidden sm:inline">Guide</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Minimal Centered Hero */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-12 pb-10 sm:pt-16 sm:pb-12 text-center">
          <h1 className="font-display font-bold text-3xl sm:text-5xl tracking-tight text-[#0F172A] text-balance max-w-2xl mx-auto leading-[1.12]">
            Simple tools for video and audio.
          </h1>
          <p className="text-sm sm:text-base text-[#6B7280] mt-3 max-w-md mx-auto">
            Fast kinetic text, captions, and edits in your browser.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={() => startToolFlow('kinetic_typography')}
              className="h-11 px-6 rounded-xl tf-gradient-bg text-white font-display font-semibold text-sm inline-flex items-center gap-2 hover:opacity-95 transition-opacity duration-150 whitespace-nowrap"
            >
              <span>Create Kinetic Text</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* Flat, Crisp Tool Cards (zero pills/badges, zero shadows, #E5E7EB hairline borders) */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-16">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {tools.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={tool.onClick}
                  className={`group rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#9CA3AF] p-6 text-left transition-colors duration-150 ${
                    tool.fullWidth
                      ? 'sm:col-span-2 lg:col-span-3 flex items-center gap-4'
                      : 'flex flex-col items-start gap-4'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-[#F3F4F6] text-[#0F172A] group-hover:bg-[#F5F3FF] group-hover:text-[#7C3AED] flex items-center justify-center shrink-0 transition-colors duration-150">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-base text-[#0F172A] leading-snug">
                      {tool.title}
                    </div>
                    <p className="text-sm text-[#6B7280] mt-1 leading-snug">
                      {tool.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Minimal Footer */}
      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6B7280]">
          <span className="font-medium text-[#374151]">Kinecutter</span>
          <div className="flex items-center gap-5 font-medium">
            <button
              type="button"
              onClick={() => onOpenToolModal('tutorials')}
              className="hover:text-[#0F172A] transition-colors duration-150"
            >
              Guide
            </button>
            <button
              type="button"
              onClick={() => onOpenToolModal('privacy_licenses')}
              className="hover:text-[#0F172A] transition-colors duration-150"
            >
              Privacy &amp; Licenses
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

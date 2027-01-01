import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Combine,
  Download,
  FileAudio,
  Film,
  FolderOpen,
  Loader2,
  Mic,
  Newspaper,
  Pause,
  Plane,
  Play,
  Radio,
  Scissors,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {KINECUT_STYLE_PRESETS} from '../../data/kinecutPresets';
import {
  createBuiltInBgmWavUrl,
  encodeMonoWav,
} from '../../services/audioTools';
import {
  createSimpleSegmentFromText,
  generateAiVoiceWavUrl,
  SUPPORTED_LANGUAGES,
} from '../../services/transcription';
import {useEditorStore} from '../../store/useEditorStore';
import {PWAInstallButton} from '../PWAInstallButton';
import {ActiveModalTool} from './HomeScreen';
import {ImagePdfToolsView} from './ImagePdfToolsView';

interface ToolsModalsProps {
  activeTool: ActiveModalTool;
  onCloseTool: () => void;
  onOpenNewspaperStudio?: () => void;
  onOpenFlightMapStudio?: () => void;
}

const VOICE_GROUPS = [
  {
    group: 'Deep voices',
    items: [
      {id: 'Charon', label: 'Charon', tag: 'Warm Baritone'},
      {id: 'Fenrir', label: 'Fenrir', tag: 'Trailer Punch'},
      {id: 'Orus', label: 'Orus', tag: 'Calm Storyteller'},
    ],
  },
  {
    group: 'Medium voices',
    items: [
      {id: 'Kore', label: 'Kore', tag: 'Crisp Reel Lead'},
      {id: 'Aoede', label: 'Aoede', tag: 'Poetic Shayari'},
      {id: 'Enceladus', label: 'Enceladus', tag: 'Natural Host'},
    ],
  },
  {
    group: 'High voices',
    items: [
      {id: 'Puck', label: 'Puck', tag: 'Upbeat Creator'},
      {id: 'Zephyr', label: 'Zephyr', tag: 'Bright Explainer'},
      {id: 'Leda', label: 'Leda', tag: 'Energetic Hook'},
    ],
  },
];

type AudioSubTool =
  | 'trim'
  | 'merge'
  | 'volume_fade'
  | 'extract_video'
  | 'convert'
  | 'ringtone';

const TUTORIAL_ITEMS = [
  {
    step: '01',
    title: 'Your First 10s Kinetic Reel',
    summary:
      'Tap Kinetic Typography, upload any audio or video clip (or pick a sample), choose a style like Luxe Gold or Desi Bold, and customize each word multiplier inside Scenes.',
  },
  {
    step: '02',
    title: 'Fix Audio vs Lyrics Sync in 1 Tap',
    summary:
      'If lyrics appear earlier or later than spoken audio, tap Sync 0ms below the player (or open Config / Edit) to fine-tune the -500ms to +500ms Audio Sync Offset slider or tap Auto-Snap.',
  },
  {
    step: '03',
    title: 'Word-Perfect Auto Captions on Video',
    summary:
      'Choose Auto Captions to open the 7-tab reel studio with waveform scrubbing, outline/shadow controls, word reveal motion modes, and 1-tap AI translation.',
  },
  {
    step: '04',
    title: 'Newspaper Match Cut & Flight Map',
    summary:
      'Drop viral timeline overlays directly from Viral Effects or the Overlays tab. Customize headlines, highlight phrases, and city routes in real time.',
  },
  {
    step: '05',
    title: 'Script to Video & AI Voice Maker',
    summary:
      'Write a script in Hinglish, Hindi, or English, choose Deep, Medium, or High voices (or Offline Browser Speech), generate timed narration, and animate captions automatically.',
  },
  {
    step: '06',
    title: 'Offline 1080p / 4K MP4 Export',
    summary:
      'Render crisp 30fps or 60fps videos locally in your browser using Canvas compositing + FFmpeg.wasm MP4 conversion. Drafts stay saved on your device in IndexedDB.',
  },
];

export const ToolsModals: React.FC<ToolsModalsProps> = ({
  activeTool,
  onCloseTool,
  onOpenNewspaperStudio,
  onOpenFlightMapStudio,
}) => {
  const draftsList = useEditorStore((s) => s.draftsList);
  const captionStyle = useEditorStore((s) => s.captionStyle);
  const scriptMode = useEditorStore((s) => s.scriptMode);
  const loadDraftById = useEditorStore((s) => s.loadDraftById);
  const deleteDraftById = useEditorStore((s) => s.deleteDraftById);
  const setPickedMedia = useEditorStore((s) => s.setPickedMedia);
  const setCaptions = useEditorStore((s) => s.setCaptions);
  const setScreen = useEditorStore((s) => s.setScreen);
  const setScriptMode = useEditorStore((s) => s.setScriptMode);
  const applyStylePreset = useEditorStore((s) => s.applyStylePreset);
  const addEffect = useEditorStore((s) => s.addEffect);
  const loadSampleTemplate = useEditorStore((s) => s.loadSampleTemplate);
  const updateCaptionStyle = useEditorStore((s) => s.updateCaptionStyle);

  // Script-to-Video & Text-to-Voice states
  const [scriptText, setScriptText] = useState(
    'Bhai ye AI trick aapki reels ko viral kar degi. Abhi try karo!',
  );
  const [voice, setVoice] = useState('Kore');
  const [voiceEngine, setVoiceEngine] = useState<'gemini' | 'browser'>('gemini');
  const [voiceLang, setVoiceLang] = useState(SUPPORTED_LANGUAGES[0]);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);

  // Viral Effects customization states
  const [paperName, setPaperName] = useState('THE CREATOR CHRONICLE');
  const [newsHeadline, setNewsHeadline] = useState(
    'NOTICE: The plot twist meeting moved to Friday.',
  );
  const [newsHighlight, setNewsHighlight] = useState('plot twist');
  const [flightFrom, setFlightFrom] = useState('DEL · Delhi');
  const [flightTo, setFlightTo] = useState('DXB · Dubai');
  const [flightTheme, setFlightTheme] = useState<'dark_radar' | 'vintage_atlas'>(
    'dark_radar',
  );

  // Audio Editor 6-tool states
  const [audioSubTool, setAudioSubTool] = useState<AudioSubTool>('trim');
  const audioUploadRef = useRef<HTMLInputElement>(null);
  const mergeUploadRef = useRef<HTMLInputElement>(null);
  const [editAudioUrl, setEditAudioUrl] = useState<string | null>(null);
  const [editAudioName, setEditAudioName] = useState<string>('');
  const [mergeAudioUrl, setMergeAudioUrl] = useState<string | null>(null);
  const [mergeAudioName, setMergeAudioName] = useState<string>('');
  const [trimPctStart, setTrimPctStart] = useState(0);
  const [trimPctEnd, setTrimPctEnd] = useState(100);
  const [gainFactor, setGainFactor] = useState(1.0);
  const [fadeInSec, setFadeInSec] = useState(0.5);
  const [fadeOutSec, setFadeOutSec] = useState(0.8);
  const [convertFormat, setConvertFormat] = useState<'wav' | 'webm'>('wav');
  const [processingAudio, setProcessingAudio] = useState(false);
  const [audioToolError, setAudioToolError] = useState<string | null>(null);
  const [exportedAudioUrl, setExportedAudioUrl] = useState<string | null>(null);
  const [exportedAudioExt, setExportedAudioExt] = useState<'wav' | 'webm'>('wav');

  // BG Remover 2-tool states (Image + Video Chroma)
  const [bgTab, setBgTab] = useState<'image' | 'video'>('image');
  const bgImgInputRef = useRef<HTMLInputElement>(null);
  const bgVideoInputRef = useRef<HTMLInputElement>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const bgVideoCanvasRef = useRef<HTMLCanvasElement>(null);
  const bgVideoElRef = useRef<HTMLVideoElement | null>(null);
  const bgImageElRef = useRef<HTMLImageElement | null>(null);
  const [bgImgLoaded, setBgImgLoaded] = useState(false);
  const [bgVideoUrl, setBgVideoUrl] = useState<string | null>(null);
  const [bgVideoPlaying, setBgVideoPlaying] = useState(false);
  const [bgThreshold, setBgThreshold] = useState(42);
  const [bgMode, setBgMode] = useState<'dark' | 'green'>('dark');

  // Saved Projects delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Live video chroma loop when Video Bg Remover tab is active
  useEffect(() => {
    if (activeTool !== 'bg_remover' || bgTab !== 'video' || !bgVideoUrl) {
      return;
    }
    const vid = document.createElement('video');
    vid.src = bgVideoUrl;
    vid.loop = true;
    vid.muted = true;
    vid.playsInline = true;
    bgVideoElRef.current = vid;

    let raf = 0;
    const draw = () => {
      const canvas = bgVideoCanvasRef.current;
      if (canvas && vid.readyState >= 2) {
        if (canvas.width !== Math.min(480, vid.videoWidth || 360)) {
          canvas.width = Math.min(480, vid.videoWidth || 360);
          canvas.height = Math.round(
            (canvas.width * (vid.videoHeight || 640)) /
              Math.max(1, vid.videoWidth || 360),
          );
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const d = frame.data;
          const r0 = d[0];
          const g0 = d[1];
          const b0 = d[2];
          for (let i = 0; i < d.length; i += 4) {
            const dr = Math.abs(d[i] - r0);
            const dg = Math.abs(d[i + 1] - g0);
            const db = Math.abs(d[i + 2] - b0);
            const isGreen =
              bgMode === 'green' && d[i + 1] > d[i] + 28 && d[i + 1] > d[i + 2] + 28;
            if (isGreen || (dr + dg + db) / 3 < bgThreshold) {
              d[i + 3] = 0;
            }
          }
          ctx.putImageData(frame, 0, 0);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    vid.play().then(() => setBgVideoPlaying(true)).catch(() => {});
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      vid.pause();
      vid.src = '';
      bgVideoElRef.current = null;
      setBgVideoPlaying(false);
    };
  }, [activeTool, bgTab, bgVideoUrl, bgMode, bgThreshold]);

  const handlePreviewVoice = async (voiceId: string) => {
    setPreviewingVoice(voiceId);
    setTtsError(null);
    if (voiceEngine === 'browser' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(
        `Hi, I am ${voiceId}. Let's make your reel viral!`,
      );
      utter.pitch = VOICE_GROUPS[0].items.some((i) => i.id === voiceId)
        ? 0.78
        : VOICE_GROUPS[2].items.some((i) => i.id === voiceId)
          ? 1.25
          : 1.0;
      utter.onend = () => setPreviewingVoice(null);
      utter.onerror = () => setPreviewingVoice(null);
      window.speechSynthesis.speak(utter);
      return;
    }

    try {
      const {url} = await generateAiVoiceWavUrl({
        text: `Hi, I am ${voiceId}. Ready for your reel.`,
        voice: voiceId,
      });
      const el = new Audio(url);
      el.onended = () => setPreviewingVoice(null);
      el.onerror = () => setPreviewingVoice(null);
      await el.play();
    } catch (err: unknown) {
      setTtsError(
        err instanceof Error ? err.message : 'Preview unavailable — try Browser Offline Voice.',
      );
      setPreviewingVoice(null);
    }
  };

  const handleGenerateTTS = async (openInEditorAfter: boolean) => {
    if (!scriptText.trim()) return;
    setTtsLoading(true);
    setTtsError(null);

    const openAnimatedScript = (audioUrl: string, duration: number) => {
      setPickedMedia({
        name: 'AI_Voice_Script.wav',
        url: audioUrl,
        kind: 'audio',
        duration,
      });
      const words = scriptText.trim().split(/\s+/).filter(Boolean);
      const perScene = 5;
      const scenes = [];
      const totalChunks = Math.ceil(words.length / perScene);
      const chunkDur = duration / Math.max(1, totalChunks);
      for (let i = 0; i < words.length; i += perScene) {
        const idx = Math.floor(i / perScene);
        const slice = words.slice(i, i + perScene).join(' ');
        scenes.push(
          createSimpleSegmentFromText(
            slice,
            Number((idx * chunkDur).toFixed(2)),
            Number(((idx + 1) * chunkDur).toFixed(2)),
          ),
        );
      }
      setCaptions(scenes);
      onCloseTool();
      setScreen('editor');
    };

    try {
      if (voiceEngine === 'browser') {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(scriptText);
          utter.pitch = VOICE_GROUPS[0].items.some((i) => i.id === voice)
            ? 0.8
            : VOICE_GROUPS[2].items.some((i) => i.id === voice)
              ? 1.22
              : 1.0;
          window.speechSynthesis.speak(utter);
        }
        const wordCount = Math.max(4, scriptText.trim().split(/\s+/).length);
        const estDuration = Math.max(4, Number((wordCount * 0.42).toFixed(1)));
        const pad = await createBuiltInBgmWavUrl('lofi');
        setTtsAudioUrl(pad.url);
        if (openInEditorAfter) {
          openAnimatedScript(pad.url, estDuration);
        }
        return;
      }

      const {url, duration} = await generateAiVoiceWavUrl({
        text: scriptText,
        voice,
        style: `Speak naturally in ${voiceLang}`,
      });
      setTtsAudioUrl(url);
      if (openInEditorAfter) {
        openAnimatedScript(url, duration);
      }
    } catch (err: unknown) {
      setTtsError(
        err instanceof Error
          ? err.message
          : 'Voice generation error. Switch to Browser Offline Voice to test locally.',
      );
    } finally {
      setTtsLoading(false);
    }
  };

  const handleProcessAudioTool = async () => {
    if (!editAudioUrl) return;
    setProcessingAudio(true);
    setAudioToolError(null);
    let ctx: AudioContext | null = null;
    try {
      const res = await fetch(editAudioUrl);
      const buf = await res.arrayBuffer();
      ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(buf);
      const sr = decoded.sampleRate;
      const ch = decoded.getChannelData(0);

      const safeStartPct = Math.max(0, Math.min(trimPctStart, trimPctEnd - 5));
      const safeEndPct = Math.max(safeStartPct + 5, Math.min(100, trimPctEnd));
      let startIdx = Math.floor((ch.length * safeStartPct) / 100);
      let endIdx = Math.max(startIdx + 100, Math.floor((ch.length * safeEndPct) / 100));

      if (audioSubTool === 'ringtone') {
        startIdx = Math.floor((ch.length * safeStartPct) / 100);
        endIdx = Math.min(ch.length, startIdx + Math.floor(30 * sr));
      }

      const mainSlice = ch.slice(startIdx, endIdx);
      let combined = new Float32Array(mainSlice.length);

      if (audioSubTool === 'merge' && mergeAudioUrl) {
        const res2 = await fetch(mergeAudioUrl);
        const buf2 = await res2.arrayBuffer();
        const dec2 = await ctx.decodeAudioData(buf2);
        const ch2 = dec2.getChannelData(0);
        combined = new Float32Array(mainSlice.length + ch2.length);
        combined.set(mainSlice, 0);
        combined.set(ch2, mainSlice.length);
      } else {
        combined.set(mainSlice, 0);
      }

      const fadeInSamples =
        audioSubTool === 'volume_fade' || audioSubTool === 'ringtone'
          ? Math.min(combined.length, Math.floor(fadeInSec * sr))
          : 0;
      const fadeOutSamples =
        audioSubTool === 'volume_fade' || audioSubTool === 'ringtone'
          ? Math.min(combined.length, Math.floor((audioSubTool === 'ringtone' ? 1.5 : fadeOutSec) * sr))
          : 0;

      const out = new Float32Array(combined.length);
      for (let i = 0; i < combined.length; i++) {
        let env = gainFactor;
        if (fadeInSamples > 0 && i < fadeInSamples) {
          env *= i / fadeInSamples;
        }
        if (fadeOutSamples > 0 && i >= combined.length - fadeOutSamples) {
          env *= (combined.length - 1 - i) / fadeOutSamples;
        }
        out[i] = Math.max(-1, Math.min(1, combined[i] * env));
      }

      const wavBlob = encodeMonoWav(out, sr);
      if (audioSubTool === 'convert' && convertFormat === 'webm') {
        const dest = ctx.createMediaStreamDestination();
        const audioBuf = ctx.createBuffer(1, out.length, sr);
        audioBuf.copyToChannel(out, 0);
        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(dest);
        const rec = new MediaRecorder(dest.stream);
        const chunks: BlobPart[] = [];
        rec.ondataavailable = (ev) => ev.data.size > 0 && chunks.push(ev.data);
        const webmUrl = await new Promise<string>((resolve) => {
          rec.onstop = () =>
            resolve(URL.createObjectURL(new Blob(chunks, {type: 'audio/webm'})));
          rec.start();
          src.start();
          src.onended = () => rec.stop();
        });
        setExportedAudioUrl(webmUrl);
        setExportedAudioExt('webm');
      } else {
        setExportedAudioUrl(URL.createObjectURL(wavBlob));
        setExportedAudioExt('wav');
      }
    } catch (err: unknown) {
      setAudioToolError(
        err instanceof Error ? err.message : 'Could not decode this audio/video file.',
      );
    } finally {
      if (ctx) {
        await ctx.close().catch(() => {});
      }
      setProcessingAudio(false);
    }
  };

  const renderBgImageCutout = React.useCallback(() => {
    const img = bgImageElRef.current;
    const canvas = bgCanvasRef.current;
    if (!img || !canvas) return;
    canvas.width = Math.min(640, img.naturalWidth);
    canvas.height = Math.round(
      (canvas.width * img.naturalHeight) / Math.max(1, img.naturalWidth),
    );
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = frame.data;
    const r0 = d[0];
    const g0 = d[1];
    const b0 = d[2];
    for (let i = 0; i < d.length; i += 4) {
      const dr = Math.abs(d[i] - r0);
      const dg = Math.abs(d[i + 1] - g0);
      const db = Math.abs(d[i + 2] - b0);
      const isGreen =
        bgMode === 'green' && d[i + 1] > d[i] + 30 && d[i + 1] > d[i + 2] + 30;
      if (isGreen || (dr + dg + db) / 3 < bgThreshold) {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(frame, 0, 0);
  }, [bgMode, bgThreshold]);

  useEffect(() => {
    if (activeTool === 'bg_remover' && bgTab === 'image' && bgImgLoaded) {
      renderBgImageCutout();
    }
  }, [activeTool, bgTab, bgImgLoaded, renderBgImageCutout]);

  const handleBgImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      bgImageElRef.current = img;
      setBgImgLoaded(true);
      renderBgImageCutout();
    };
    img.src = url;
  };

  if (!activeTool) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 overflow-y-auto flex items-start justify-center p-0 sm:p-6">
      <div className="w-full max-w-2xl min-h-screen sm:min-h-0 bg-white sm:rounded-2xl sm:border sm:border-[#E5E7EB] px-5 sm:px-8 pt-4 pb-10">
        {/* Clean Tool Header */}
        <div className="flex items-center justify-between gap-3 h-12 pb-3 mb-6 border-b border-[#E5E7EB]">
          <button
            type="button"
            onClick={onCloseTool}
            aria-label="Back"
            className="w-9 h-9 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] flex items-center justify-center text-[#0F172A] shrink-0 transition-colors duration-150"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="font-display font-semibold text-base text-[#0F172A] truncate">
            {activeTool === 'script_to_video' && 'Script to Video'}
            {activeTool === 'text_to_voice' && 'AI Voice Studio'}
            {activeTool === 'viral_effects' && 'Viral Effects'}
            {activeTool === 'audio_editor' && 'Audio Studio'}
            {activeTool === 'bg_remover' && 'Bg Remover'}
            {activeTool === 'image_pdf_tools' && 'Image & PDF Tools'}
            {activeTool === 'drafts' && 'Saved Projects'}
            {activeTool === 'tutorials' && 'Guide & Info'}
            {activeTool === 'privacy_licenses' && 'Privacy & Open Source'}
            {activeTool === 'settings' && 'Settings'}
            {activeTool === 'templates' && 'Templates & Styles'}
          </span>
          <div className="w-9 text-right text-xs font-mono text-[#6B7280] shrink-0">
            {activeTool === 'drafts' ? draftsList.length : ''}
          </div>
        </div>

        {/* 1. SCRIPT TO VIDEO & 2. TEXT TO VOICE */}
        {(activeTool === 'script_to_video' ||
          activeTool === 'text_to_voice') && (
          <div className="space-y-4">
            {/* Engine Switcher */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVoiceEngine('gemini')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                  voiceEngine === 'gemini'
                    ? 'bg-[#F5F3FF] border-[#8B5CF6] text-[#7C3AED]'
                    : 'bg-white border-[#E2E8F0] text-[#475569]'
                }`}
              >
                Gemini AI Voice
              </button>
              <button
                type="button"
                onClick={() => setVoiceEngine('browser')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors ${
                  voiceEngine === 'browser'
                    ? 'bg-[#F5F3FF] border-[#8B5CF6] text-[#7C3AED]'
                    : 'bg-white border-[#E2E8F0] text-[#475569]'
                }`}
              >
                Browser Offline Voice
              </button>
            </div>

            <div className="tf-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#7C3AED]">
                  <Mic className="w-4 h-4" />
                  <span>Script &amp; Language</span>
                </div>
                <select
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  className="bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-1 text-xs text-[#0F172A] max-w-[180px]"
                >
                  {SUPPORTED_LANGUAGES.slice(0, 18).map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={4}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                maxLength={1500}
                placeholder="Type or paste your reel script here..."
                className="w-full rounded-xl bg-white border border-[#E2E8F0] p-3 text-sm text-[#0F172A] outline-none focus:border-[#8B5CF6]"
              />
              <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                <span>{scriptText.length} / 1500 letters</span>
                <span>Selected: {voice}</span>
              </div>
            </div>

            {/* Categorized Voices (Deep / Medium / High) */}
            <div className="tf-card rounded-2xl p-4 space-y-3">
              {VOICE_GROUPS.map((grp) => (
                <div key={grp.group} className="space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
                    {grp.group}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {grp.items.map((v) => {
                      const active = voice === v.id;
                      const isPreview = previewingVoice === v.id;
                      return (
                        <div
                          key={v.id}
                          onClick={() => setVoice(v.id)}
                          role="button"
                          tabIndex={0}
                          className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                            active
                              ? 'bg-[#F5F3FF] border-[#8B5CF6]'
                              : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#0F172A]">
                              {v.label}
                            </div>
                            <div className="text-[10px] text-[#64748B] truncate">
                              {v.tag}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePreviewVoice(v.id);
                            }}
                            aria-label={`Preview ${v.label}`}
                            className="w-7 h-7 rounded-full bg-[#F3E8FF] text-[#7C3AED] flex items-center justify-center shrink-0"
                          >
                            {isPreview ? (
                              <Pause className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3 ml-0.5" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {ttsError && (
              <p className="text-xs text-rose-700 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
                {ttsError}
              </p>
            )}

            <button
              type="button"
              disabled={ttsLoading}
              onClick={() => handleGenerateTTS(activeTool === 'script_to_video')}
              className="w-full h-12 rounded-2xl tf-gradient-bg disabled:opacity-60 text-white shadow-sm hover:opacity-95 font-display font-bold text-sm flex items-center justify-center gap-2"
            >
              {ttsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {ttsLoading
                  ? 'Generating Voice...'
                  : activeTool === 'script_to_video'
                    ? 'Generate Voice & Animate Text →'
                    : 'Generate Voiceover'}
              </span>
            </button>

            {ttsAudioUrl && activeTool === 'text_to_voice' && (
              <div className="tf-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  <Volume2 className="w-4 h-4 text-[#7C3AED]" />
                  <span>Voiceover Ready</span>
                </div>
                <audio controls src={ttsAudioUrl} className="w-full" />
                <a
                  href={ttsAudioUrl}
                  download="kinecutter_voiceover.wav"
                  className="w-full py-2.5 rounded-xl bg-[#F3E8FF] border border-[#8B5CF6]/40 text-[#7C3AED] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Save Audio (WAV)</span>
                </a>
              </div>
            )}
          </div>
        )}

        {/* 3. VIRAL EFFECTS HUB */}
        {activeTool === 'viral_effects' && (
          <div className="space-y-4">
            <p className="text-xs text-[#64748B]">
              Customize a viral effect template and jump directly into the editor.
            </p>

            {/* Newspaper Match Cut Card */}
            <div className="rounded-3xl overflow-hidden tf-card">
              <div className="h-44 bg-[#E6DEC8] p-5 flex flex-col justify-center text-[#1B1916] relative">
                <span className="font-mono text-[10px] tracking-widest opacity-60 uppercase">
                  {paperName}
                </span>
                <p className="font-display font-bold text-lg mt-1 leading-snug">
                  {newsHeadline}
                </p>
                <span className="mt-2 inline-block self-start px-2 py-0.5 bg-[#FACC15] text-xs font-bold">
                  Highlight: {newsHighlight}
                </span>
              </div>
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Newspaper className="w-4 h-4 text-[#FACC15]" />
                    <h3 className="font-display font-bold text-base text-[#0F172A]">
                      Newspaper Match Cut
                    </h3>
                  </div>
                  {onOpenNewspaperStudio && (
                    <button
                      type="button"
                      onClick={onOpenNewspaperStudio}
                      className="px-3 py-1 rounded-full bg-[#FACC15] text-[#0B0E0C] text-[11px] font-bold hover:bg-[#FDE047]"
                    >
                      Open Studio
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <input
                    type="text"
                    value={paperName}
                    onChange={(e) => setPaperName(e.target.value)}
                    placeholder="Paper name"
                    className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
                  />
                  <input
                    type="text"
                    value={newsHighlight}
                    onChange={(e) => setNewsHighlight(e.target.value)}
                    placeholder="Highlight phrase"
                    className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
                  />
                  <input
                    type="text"
                    value={newsHeadline}
                    onChange={(e) => setNewsHeadline(e.target.value)}
                    placeholder="Headline text"
                    className="sm:col-span-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    loadSampleTemplate('creator_hook_reel');
                    addEffect({
                      id: `fx_news_${Date.now()}`,
                      type: 'newspaper_match_cut',
                      label: 'Newspaper Match Cut',
                      start: 0.2,
                      end: 3.2,
                      intensity: 0.95,
                      newspaper: {
                        paperName: paperName || 'THE CREATOR CHRONICLE',
                        dateLabel: 'BREAKING · 2026',
                        headline: newsHeadline,
                        subhead: 'Kinetic captions skyrocket retention.',
                        highlightPhrase: newsHighlight,
                        highlightColor: '#FACC15',
                        paperTone: 'vintage',
                      },
                    });
                    onCloseTool();
                    setScreen('editor');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#FACC15] text-[#171403] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <span>Create</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Flight Map Card */}
            <div className="rounded-3xl overflow-hidden tf-card">
              <div className="h-40 bg-[#071921] p-5 flex flex-col justify-between relative">
                <span className="text-[11px] font-mono text-[#0891B2]">
                  {flightFrom} → {flightTo}
                </span>
                <div className="flex items-center justify-center">
                  <Plane className="w-10 h-10 text-[#7C3AED] rotate-45" />
                </div>
                <span className="text-[11px] text-[#64748B]">
                  Animated great-circle route arc ({flightTheme === 'dark_radar' ? 'Dark Radar' : 'Vintage Atlas'})
                </span>
              </div>
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Plane className="w-4 h-4 text-[#0891B2]" />
                    <h3 className="font-display font-bold text-base text-[#0F172A]">
                      Flight Map
                    </h3>
                  </div>
                  {onOpenFlightMapStudio && (
                    <button
                      type="button"
                      onClick={onOpenFlightMapStudio}
                      className="px-3 py-1 rounded-full bg-[#38BDF8] text-[#07131A] text-[11px] font-bold hover:bg-[#7DD3FC]"
                    >
                      Open Studio
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <input
                    type="text"
                    value={flightFrom}
                    onChange={(e) => setFlightFrom(e.target.value)}
                    placeholder="From city"
                    className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
                  />
                  <input
                    type="text"
                    value={flightTo}
                    onChange={(e) => setFlightTo(e.target.value)}
                    placeholder="To city"
                    className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
                  />
                  <select
                    value={flightTheme}
                    onChange={(e) =>
                      setFlightTheme(
                        e.target.value as 'dark_radar' | 'vintage_atlas',
                      )
                    }
                    className="col-span-2 sm:col-span-1 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[#0F172A]"
                  >
                    <option value="dark_radar">Dark Radar</option>
                    <option value="vintage_atlas">Vintage Atlas</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    loadSampleTemplate('travel_flight_vlog');
                    addEffect({
                      id: `fx_map_${Date.now()}`,
                      type: 'flight_map',
                      label: 'Flight Map',
                      start: 0.4,
                      end: 4.5,
                      intensity: 0.95,
                      flightMap: {
                        fromLabel: flightFrom || 'DEL · Delhi',
                        fromX: 0.72,
                        fromY: 0.56,
                        toLabel: flightTo || 'DXB · Dubai',
                        toX: 0.28,
                        toY: 0.36,
                        routeColor: '#2563EB',
                        showCoordinates: true,
                        theme: flightTheme,
                      },
                    });
                    onCloseTool();
                    setScreen('editor');
                  }}
                  className="px-5 py-2.5 rounded-xl tf-gradient-bg text-white shadow-sm text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <span>Create</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 4. AUDIO EDITOR (6 TOOLS) */}
        {activeTool === 'audio_editor' && (
          <div className="space-y-4">
            {/* 6-Tool Selector Grid */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  {id: 'trim', label: 'Trim & Cut', icon: <Scissors className="w-3.5 h-3.5" />},
                  {id: 'merge', label: 'Merge Tracks', icon: <Combine className="w-3.5 h-3.5" />},
                  {id: 'volume_fade', label: 'Volume & Fade', icon: <Sliders className="w-3.5 h-3.5" />},
                  {id: 'extract_video', label: 'Video → Audio', icon: <Film className="w-3.5 h-3.5" />},
                  {id: 'convert', label: 'Convert WAV/WebM', icon: <FileAudio className="w-3.5 h-3.5" />},
                  {id: 'ringtone', label: 'Ringtone 30s', icon: <Radio className="w-3.5 h-3.5" />},
                ] as const
              ).map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    setAudioSubTool(tool.id);
                    setExportedAudioUrl(null);
                  }}
                  className={`p-2.5 rounded-xl border font-semibold flex flex-col items-center gap-1.5 text-center transition-all ${
                    audioSubTool === tool.id
                      ? 'bg-[#FFF1F2] border-[#FB7185] text-[#E11D48]'
                      : 'bg-white border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  {tool.icon}
                  <span className="text-[11px] leading-tight">{tool.label}</span>
                </button>
              ))}
            </div>

            <input
              ref={audioUploadRef}
              type="file"
              accept={audioSubTool === 'extract_video' ? 'video/*' : 'audio/*,video/*'}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setEditAudioName(file.name);
                setEditAudioUrl(URL.createObjectURL(file));
                setExportedAudioUrl(null);
                setAudioToolError(null);
              }}
              className="hidden"
            />
            <input
              ref={mergeUploadRef}
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setMergeAudioName(file.name);
                setMergeAudioUrl(URL.createObjectURL(file));
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => audioUploadRef.current?.click()}
              className="w-full py-6 rounded-2xl border-2 border-dashed border-[#CBD5E1] bg-white flex flex-col items-center gap-2"
            >
              <Upload className="w-5 h-5 text-[#7C3AED]" />
              <span className="text-xs font-semibold text-[#0F172A] px-4 text-center">
                {editAudioName ||
                  (audioSubTool === 'extract_video'
                    ? 'Pick MP4 / MOV Video to Extract Audio'
                    : 'Upload Audio / Video File')}
              </span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const beat = await createBuiltInBgmWavUrl('hype');
                setEditAudioName(beat.name);
                setEditAudioUrl(beat.url);
                setExportedAudioUrl(null);
              }}
              className="w-full py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-semibold text-[#7C3AED]"
            >
              Load Built-In Hype Beat (12s WAV)
            </button>

            {audioSubTool === 'merge' && (
              <button
                type="button"
                onClick={() => mergeUploadRef.current?.click()}
                className="w-full py-3 rounded-xl bg-[#F8FAFC] border border-dashed border-[#CBD5E1] text-xs font-semibold text-[#0F172A] flex items-center justify-center gap-2"
              >
                <AudioLines className="w-4 h-4 text-[#FB7185]" />
                <span>
                  {mergeAudioName
                    ? `Second Track: ${mergeAudioName}`
                    : '+ Pick Second Audio Track to Append'}
                </span>
              </button>
            )}

            {audioToolError && (
              <p className="text-xs text-rose-700 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
                {audioToolError}
              </p>
            )}

            {editAudioUrl && (
              <div className="tf-card rounded-2xl p-4 space-y-3 text-xs">
                <audio controls src={editAudioUrl} className="w-full" />

                {(audioSubTool === 'trim' || audioSubTool === 'ringtone') && (
                  <>
                    <label className="block space-y-1">
                      <span className="flex justify-between text-[#334155]">
                        <span>Start Point</span>
                        <span className="font-mono">{trimPctStart}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={85}
                        value={trimPctStart}
                        onChange={(e) => setTrimPctStart(Number(e.target.value))}
                        className="w-full"
                      />
                    </label>
                    {audioSubTool === 'trim' && (
                      <label className="block space-y-1">
                        <span className="flex justify-between text-[#334155]">
                          <span>End Point</span>
                          <span className="font-mono">{trimPctEnd}%</span>
                        </span>
                        <input
                          type="range"
                          min={15}
                          max={100}
                          value={trimPctEnd}
                          onChange={(e) => setTrimPctEnd(Number(e.target.value))}
                          className="w-full"
                        />
                      </label>
                    )}
                  </>
                )}

                {audioSubTool === 'volume_fade' && (
                  <>
                    <label className="block space-y-1">
                      <span className="flex justify-between text-[#334155]">
                        <span>Volume Gain</span>
                        <span className="font-mono">{gainFactor.toFixed(1)}x</span>
                      </span>
                      <input
                        type="range"
                        min={0.2}
                        max={2.4}
                        step={0.1}
                        value={gainFactor}
                        onChange={(e) => setGainFactor(Number(e.target.value))}
                        className="w-full"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[#334155]">Fade In: {fadeInSec}s</span>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.1}
                          value={fadeInSec}
                          onChange={(e) => setFadeInSec(Number(e.target.value))}
                          className="w-full"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[#334155]">Fade Out: {fadeOutSec}s</span>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.1}
                          value={fadeOutSec}
                          onChange={(e) => setFadeOutSec(Number(e.target.value))}
                          className="w-full"
                        />
                      </label>
                    </div>
                  </>
                )}

                {audioSubTool === 'convert' && (
                  <div className="grid grid-cols-2 gap-2">
                    {(['wav', 'webm'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setConvertFormat(fmt)}
                        className={`py-2 rounded-xl font-bold uppercase ${
                          convertFormat === fmt
                            ? 'tf-gradient-bg text-white shadow-sm'
                            : 'bg-white border border-[#E2E8F0] text-[#475569]'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  disabled={processingAudio}
                  onClick={handleProcessAudioTool}
                  className="w-full py-2.5 rounded-xl tf-gradient-bg text-white shadow-sm font-bold"
                >
                  {processingAudio
                    ? 'Processing...'
                    : audioSubTool === 'ringtone'
                      ? 'Create 30s Ringtone (WAV)'
                      : `Process & Export ${audioSubTool === 'convert' ? convertFormat.toUpperCase() : 'WAV'}`}
                </button>

                {exportedAudioUrl && (
                  <div className="space-y-2 pt-1">
                    <audio controls src={exportedAudioUrl} className="w-full" />
                    <a
                      href={exportedAudioUrl}
                      download={`kinecutter_edited_audio.${exportedAudioExt}`}
                      className="w-full py-2.5 rounded-xl bg-[#F8FAFC] border border-[#8B5CF6] text-[#7C3AED] font-bold flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download {exportedAudioExt.toUpperCase()}</span>
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 5. BG REMOVER (2 TOOLS: IMAGE + VIDEO CHROMA) */}
        {activeTool === 'bg_remover' && (
          <div className="space-y-6 text-sm">
            {/* Clean Segmented Toggle: Image / Video */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3F4F6]">
              <button
                type="button"
                onClick={() => setBgTab('image')}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors duration-150 ${
                  bgTab === 'image'
                    ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                    : 'text-[#6B7280] hover:text-[#0F172A]'
                }`}
              >
                Image
              </button>
              <button
                type="button"
                onClick={() => setBgTab('video')}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors duration-150 ${
                  bgTab === 'video'
                    ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                    : 'text-[#6B7280] hover:text-[#0F172A]'
                }`}
              >
                Video
              </button>
            </div>

            {/* Clean Focused Upload Area */}
            {bgTab === 'image' ? (
              <div className="space-y-5">
                <input
                  ref={bgImgInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleBgImageSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bgImgInputRef.current?.click()}
                  className="w-full py-12 px-6 rounded-2xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] hover:border-[#7C3AED] hover:bg-[#F5F3FF]/40 flex flex-col items-center gap-2.5 transition-colors duration-150"
                >
                  <Scissors className="w-6 h-6 text-[#7C3AED]" />
                  <span className="font-display font-semibold text-base text-[#0F172A]">
                    {bgImgLoaded ? 'Replace image' : 'Choose an image'}
                  </span>
                  <span className="text-xs text-[#6B7280]">
                    PNG, JPG, or WebP
                  </span>
                </button>

                <div className={bgImgLoaded ? 'flex items-center justify-center' : 'hidden'}>
                  <canvas
                    ref={bgCanvasRef}
                    className="max-w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB]"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <input
                  ref={bgVideoInputRef}
                  type="file"
                  accept="video/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setBgVideoUrl(URL.createObjectURL(file));
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bgVideoInputRef.current?.click()}
                  className="w-full py-12 px-6 rounded-2xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] hover:border-[#7C3AED] hover:bg-[#F5F3FF]/40 flex flex-col items-center gap-2.5 transition-colors duration-150"
                >
                  <Video className="w-6 h-6 text-[#7C3AED]" />
                  <span className="font-display font-semibold text-base text-[#0F172A]">
                    {bgVideoUrl ? 'Replace video' : 'Choose a video'}
                  </span>
                  <span className="text-xs text-[#6B7280]">
                    MP4, MOV, or WebM
                  </span>
                </button>

                {bgVideoUrl && (
                  <div className="space-y-3">
                    <canvas
                      ref={bgVideoCanvasRef}
                      className="max-w-full mx-auto rounded-xl border border-[#E5E7EB] bg-[#F9FAFB]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const v = bgVideoElRef.current;
                        if (!v) return;
                        if (v.paused) {
                          v.play().then(() => setBgVideoPlaying(true)).catch(() => {});
                        } else {
                          v.pause();
                          setBgVideoPlaying(false);
                        }
                      }}
                      className="w-full h-10 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#0F172A] text-xs font-semibold transition-colors duration-150"
                    >
                      {bgVideoPlaying ? 'Pause Preview' : 'Play Preview'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Minimal Controls Row */}
            <div className="pt-5 border-t border-[#E5E7EB] space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3F4F6]">
                <button
                  type="button"
                  onClick={() => setBgMode('dark')}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors duration-150 ${
                    bgMode === 'dark'
                      ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:text-[#0F172A]'
                  }`}
                >
                  Auto Cutout
                </button>
                <button
                  type="button"
                  onClick={() => setBgMode('green')}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors duration-150 ${
                    bgMode === 'green'
                      ? 'bg-white text-[#0F172A] border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:text-[#0F172A]'
                  }`}
                >
                  Green Screen
                </button>
              </div>

              <label className="block space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#374151]">Sensitivity</span>
                  <span className="font-mono tabular-nums text-[#6B7280]">
                    {bgThreshold}
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={bgThreshold}
                  onChange={(e) => setBgThreshold(Number(e.target.value))}
                  className="w-full"
                />
              </label>

              {bgTab === 'image' && bgImgLoaded && (
                <button
                  type="button"
                  onClick={() => {
                    const url = bgCanvasRef.current?.toDataURL('image/png');
                    if (!url) return;
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'kinecutter_cutout.png';
                    a.click();
                  }}
                  className="w-full h-11 rounded-xl tf-gradient-bg text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity duration-150"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </button>
              )}

              {bgTab === 'video' && bgVideoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const url = bgVideoCanvasRef.current?.toDataURL('image/png');
                    if (!url) return;
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'kinecutter_video_cutout.png';
                    a.click();
                  }}
                  className="w-full h-11 rounded-xl tf-gradient-bg text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity duration-150"
                >
                  <Download className="w-4 h-4" />
                  <span>Save Cutout Frame (PNG)</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* 5B. IMAGE & PDF TOOLS (100% CLIENT-SIDE) */}
        {activeTool === 'image_pdf_tools' && <ImagePdfToolsView />}

        {/* 6. SAVED PROJECTS */}
        {activeTool === 'drafts' && (
          <div className="space-y-3">
            {draftsList.length === 0 ? (
              <p className="text-center text-xs text-[#64748B] py-12">
                No saved projects yet. Start a project from the home dashboard.
              </p>
            ) : (
              draftsList.map((d) => (
                <div
                  key={d.id}
                  className="p-4 rounded-2xl tf-card flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center shrink-0">
                      <FolderOpen className="w-4 h-4 text-[#7C3AED]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#0F172A] truncate">
                        {d.title}
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                        {d.sceneCount} scenes · {d.wordCount} words · {d.duration.toFixed(1)}s
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        {new Date(d.updatedAt).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        loadDraftById(d.id);
                        onCloseTool();
                      }}
                      className="px-3 py-2 rounded-xl tf-gradient-bg text-white shadow-sm text-xs font-bold"
                    >
                      Open →
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(d.id)}
                      aria-label={`Delete ${d.title}`}
                      className="p-2 rounded-xl text-rose-600 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}

            {confirmDeleteId && (
              <div
                className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-5"
                onClick={() => setConfirmDeleteId(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-xs rounded-2xl bg-white border border-[#E5E7EB] p-6 text-center space-y-4"
                >
                  <div>
                    <h3 className="font-display font-bold text-base text-[#0F172A]">
                      Delete Project?
                    </h3>
                    <p className="text-xs text-[#64748B] mt-1">
                      This saved draft will be removed permanently.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="flex-1 py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0F172A]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteDraftById(confirmDeleteId);
                        setConfirmDeleteId(null);
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-rose-500 text-white text-xs font-bold"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 7. TUTORIALS */}
        {activeTool === 'tutorials' && (
          <div className="space-y-3">
            {TUTORIAL_ITEMS.map((t) => (
              <div key={t.step} className="tf-card rounded-2xl p-4 flex gap-3">
                <span className="w-8 h-8 rounded-xl bg-[#F3E8FF] border border-[#DDD6FE] font-mono text-xs font-bold text-[#7C3AED] flex items-center justify-center shrink-0">
                  {t.step}
                </span>
                <div>
                  <h4 className="font-display font-bold text-sm text-[#0F172A]">
                    {t.title}
                  </h4>
                  <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                    {t.summary}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 8. PRIVACY & OPEN SOURCE */}
        {activeTool === 'privacy_licenses' && (
          <div className="space-y-3 text-xs">
            <div className="tf-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#7C3AED]">
                <ShieldCheck className="w-4 h-4" />
                <span>Local-First Privacy</span>
              </div>
              <p className="text-[#475569] leading-relaxed">
                All video rendering, canvas captions, BG removal, audio trimming,
                and project drafts (IndexedDB) run directly in your browser.
                Your media files stay on your device; only extracted compressed
                audio snippets are sent for AI transcription or voice synthesis
                when you run AI tools.
              </p>
            </div>

            <div className="tf-card rounded-2xl p-4 space-y-2">
              <div className="font-bold text-sm text-[#0F172A]">
                Open-Source Components
              </div>
              <ul className="space-y-1.5 text-[#64748B]">
                <li>• FFmpeg.wasm — Client-side MP4 video transcoding</li>
                <li>• Google Fonts — 300+ Latin &amp; Devanagari typography families</li>
                <li>• Web Audio API — Speech onset detection, mixing &amp; beat markers</li>
                <li>• Lucide Icons &amp; Tailwind CSS — Responsive interface primitives</li>
              </ul>
            </div>
          </div>
        )}

        {/* 9. SETTINGS */}
        {activeTool === 'settings' && (
          <div className="space-y-4 text-xs">
            <div className="tf-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Settings className="w-4 h-4 text-[#8B5CF6]" />
                <span>Install Kinecutter App (PWA)</span>
              </div>
              <p className="text-[#64748B] leading-relaxed">
                Install Kinecutter to your home screen for fullscreen editing, offline drafts, and instant launch.
              </p>
              <PWAInstallButton showFallback />
            </div>

            <div className="tf-card rounded-2xl p-4 space-y-3">
              <div className="font-bold text-sm text-[#0F172A]">Default Script Language</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setScriptMode('hinglish')}
                  className={`py-2.5 rounded-xl font-bold border ${
                    scriptMode === 'hinglish'
                      ? 'tf-gradient-bg border-transparent text-white'
                      : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  Hinglish (Roman)
                </button>
                <button
                  type="button"
                  onClick={() => setScriptMode('devanagari')}
                  className={`py-2.5 rounded-xl font-bold border ${
                    scriptMode === 'devanagari'
                      ? 'tf-gradient-bg border-transparent text-white'
                      : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  Hindi (Devanagari)
                </button>
              </div>
            </div>

            <div className="tf-card rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm text-[#0F172A]">Auto-Emoji on Keywords</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">
                  Automatically pop expressive emojis next to key words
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
                className={`w-12 h-7 rounded-full p-1 transition-all shrink-0 ${
                  captionStyle.autoEmojiPop ? 'tf-gradient-bg' : 'bg-[#CBD5E1]'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    captionStyle.autoEmojiPop ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="tf-card rounded-2xl p-4 space-y-2">
              <div className="font-bold text-sm text-[#0F172A]">Privacy &amp; Storage</div>
              <p className="text-[#64748B] leading-relaxed">
                Your drafts and media stay local on your device inside IndexedDB. All {draftsList.length} saved drafts are stored privately in this browser.
              </p>
              <button
                type="button"
                onClick={() => {
                  onCloseTool();
                }}
                className="w-full py-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] font-bold text-[#0F172A]"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* 10. TEMPLATES & STYLES */}
        {activeTool === 'templates' && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <div className="text-sm font-bold text-[#0F172A]">Active Style</div>
              <div className="grid grid-cols-1 gap-2.5">
                {KINECUT_STYLE_PRESETS.slice(0, 1).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      applyStylePreset(preset.id);
                      onCloseTool();
                      setScreen('pick_media');
                    }}
                    className="rounded-2xl overflow-hidden border border-[#E2E8F0] bg-white text-left"
                  >
                    <div
                      style={{backgroundColor: preset.cardBg}}
                      className="h-20 px-2 flex flex-col items-center justify-center text-center"
                    >
                      {preset.previewLines.slice(0, 2).map((line, i) => (
                        <span
                          key={i}
                          style={{
                            fontFamily: `"${line.fontFamily}", sans-serif`,
                            color: line.color,
                          }}
                          className="text-xs font-bold leading-tight truncate max-w-full"
                        >
                          {line.text}
                        </span>
                      ))}
                    </div>
                    <div className="px-3 py-2 text-[11px] font-bold text-[#0F172A] border-t border-[#E2E8F0]">
                      {preset.name}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

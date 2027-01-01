export type AspectRatio = '9:16' | '16:9' | '1:1';

export type SafeZoneMode = 'none' | 'reels' | 'shorts' | 'grid';

export type KineCutScreen =
  | 'home'
  | 'pick_media'
  | 'style_picker'
  | 'generating'
  | 'editor';

export type KineCutFlowMode = 'kinetic_typography' | 'auto_captions';

export type EditorTabId =
  | 'scenes'
  | 'overlays'
  | 'config'
  | 'bg'
  | 'styles'
  | 'sfx';

export type AutoCaptionTabId = 'styles' | 'edit' | 'translate';

export type ScriptMode = 'hinglish' | 'devanagari';

export type AutoEmojiLevel = 'off' | 'few' | 'some' | 'many';

export type WordAnimationType =
  | 'pop'
  | 'bounce'
  | 'typewriter'
  | 'fade'
  | 'slide'
  | 'karaoke';

export type StyleCategory = 'All' | 'Love & Shayari';

export interface CaptionWord {
  id: string;
  hinglishWord: string;
  devanagariWord: string;
  start: number;
  end: number;
  startTimeMs?: number;
  endTimeMs?: number;
  isKeyword: boolean;
  sizeMultiplier: number; // e.g., 2.0, 3.7
  wordColor?: string;
  emoji: string;
}

export interface CaptionSegment {
  id: string;
  start: number;
  end: number;
  startTimeMs?: number;
  endTimeMs?: number;
  hinglishText: string;
  devanagariText: string;
  suggestedEmoji: string;
  words: CaptionWord[];
}

export interface CaptionStyleConfig {
  presetId: string;
  presetName: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 400 | 500 | 600 | 700 | 800 | 900;
  textColor: string;
  activeWordColor: string;
  keywordColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  backgroundEnabled: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  backgroundRadius: number;
  backgroundPaddingX: number;
  backgroundPaddingY: number;
  canvasBgColor: string;
  letterSpacing: number;
  lineHeight: number;
  wordGapEnabled: boolean;
  captionLines: 1 | 2;
  italic: boolean;
  shadowType: 'soft' | 'hard' | '3d' | 'block';
  motionEntrance: 'none' | 'fade' | 'pop' | 'slide_up';
  motionRevealMode: 'reveal' | 'dim_others' | 'fade' | 'all';
  motionSpeed: 'slow' | 'normal' | 'fast';
  audioSyncOffset: number; // seconds: + later, - earlier
  gradientEnabled: boolean;
  gradientStart: string;
  gradientEnd: string;
  uppercase: boolean;
  animation: WordAnimationType;
  positionX: number; // normalized 0..1
  positionY: number; // normalized 0..1
  maxWidthPct: number;
  autoEmojiPop: boolean;
  autoEmojiLevel: AutoEmojiLevel;
  autoKeywordHighlight: boolean;
}

export interface StylePreset {
  id: string;
  name: string;
  subtitle: string;
  category: Exclude<StyleCategory, 'All'>;
  cardBg: string;
  previewLines: Array<{
    text: string;
    fontFamily: string;
    color: string;
    italic?: boolean;
    uppercase?: boolean;
    sizeClass?: string;
    bgPill?: string;
    glow?: string;
  }>;
  config: Partial<CaptionStyleConfig>;
}

export interface VideoClip {
  id: string;
  name: string;
  sourceUrl: string;
  mediaKind: 'video' | 'image' | 'audio' | 'solid';
  solidColor?: string;
  sourceDuration: number;
  trimStart: number;
  trimEnd: number;
  timelineStart: number;
  playbackRate: number;
  volume: number;
  muted: boolean;
  width: number;
  height: number;
}

export type VisualEffectType =
  | 'newspaper_match_cut'
  | 'flight_map'
  | 'camera_shake'
  | 'beat_zoom'
  | 'glitch'
  | 'blur_transition';

export interface NewspaperConfig {
  headline: string;
  subhead: string;
  paperName: string;
  dateLabel: string;
  highlightPhrase: string;
  highlightColor: string;
  paperTone: 'vintage' | 'crisp';
}

export interface FlightMapConfig {
  fromLabel: string;
  fromX: number;
  fromY: number;
  toLabel: string;
  toX: number;
  toY: number;
  routeColor: string;
  showCoordinates: boolean;
  theme: 'dark_radar' | 'vintage_atlas';
}

export interface TimelineEffect {
  id: string;
  type: VisualEffectType;
  label: string;
  start: number;
  end: number;
  intensity: number;
  newspaper?: NewspaperConfig;
  flightMap?: FlightMapConfig;
}

export interface StickerLayer {
  id: string;
  kind: 'emoji' | 'badge' | 'callout_text';
  content: string;
  subtext?: string;
  start: number;
  end: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  color: string;
  bgColor: string;
  fontFamily: string;
}

export interface AudioSettings {
  bgmUrl: string | null;
  bgmName: string | null;
  bgmDuration: number;
  bgmVolume: number;
  originalVolume: number;
  fadeInSec: number;
  fadeOutSec: number;
  voiceEnhance: boolean;
  beatMarkers: number[];
  snapToBeat: boolean;
  waveformPeaks?: number[];
}

export interface DraftSummary {
  id: string;
  title: string;
  updatedAt: number;
  aspectRatio: AspectRatio;
  duration: number;
  sceneCount: number;
  wordCount: number;
}

export type ExportResolution = '720p' | '1080p';
export type ExportFps = 30 | 60;

export interface ExportProgressState {
  status: 'idle' | 'rendering_frames' | 'transcoding_mp4' | 'complete' | 'error';
  progress: number;
  message: string;
  outputUrl: string | null;
  outputFilename: string | null;
  usedFallbackWebm: boolean;
}

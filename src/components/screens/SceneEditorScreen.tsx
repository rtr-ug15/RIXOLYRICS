import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlignCenter,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  GripVertical,
  Image as ImageIcon,
  Languages,
  Layers,
  Loader2,
  Maximize2,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  Video,
  X,
} from 'lucide-react';
import {
  ensureGoogleFontLoaded,
  ensurePresetFontsLoaded,
} from '../../data/googleFonts';
import {KINECUT_STYLE_PRESETS} from '../../data/kinecutPresets';
import {
  createBuiltInBgmWavUrl,
  detectBeatMarkersFromUrl,
  extractWaveformPeaksFromUrl,
  generateProceduralWaveformPeaks,
  probeAudioFile,
} from '../../services/audioTools';
import {saveMediaBlob} from '../../services/indexedDb';
import {WaveformTimeline} from '../WaveformTimeline';
import {
  SUPPORTED_LANGUAGES,
  transliterateCaptionsBatch,
} from '../../services/transcription';
import {useEditorStore} from '../../store/useEditorStore';
import {
  AspectRatio,
  AutoCaptionTabId,
  AutoEmojiLevel,
  EditorTabId,
} from '../../types/editor';
import {renderEditorFrame} from '../../utils/canvasRenderer';
import {
  msToSec,
  secToMs,
} from '../../utils/syncTiming';

interface SceneEditorScreenProps {
  onOpenExport: () => void;
}

const EDITOR_TABS: Array<{id: EditorTabId; label: string; icon: React.ReactNode}> = [
  {id: 'scenes', label: 'Scenes', icon: <Layers className="w-3.5 h-3.5" />},
  {id: 'overlays', label: 'Overlays', icon: <Sparkles className="w-3.5 h-3.5" />},
  {id: 'config', label: 'Config', icon: <SlidersHorizontal className="w-3.5 h-3.5" />},
  {id: 'bg', label: 'BG', icon: <ImageIcon className="w-3.5 h-3.5" />},
  {id: 'styles', label: 'Styles', icon: <Palette className="w-3.5 h-3.5" />},
  {id: 'sfx', label: 'SFX', icon: <Music className="w-3.5 h-3.5" />},
];

const AUTO_CAPTION_TABS: Array<{
  id: AutoCaptionTabId;
  label: string;
  icon: React.ReactNode;
}> = [
  {id: 'styles', label: 'Styles', icon: <Palette className="w-3.5 h-3.5" />},
  {id: 'edit', label: 'Edit', icon: <AlignCenter className="w-3.5 h-3.5" />},
  {id: 'translate', label: 'Translate', icon: <Languages className="w-3.5 h-3.5" />},
];

const TRANSLATE_QUICK_LANGUAGES = [
  'Hindi (Devanagari)',
  'Hinglish (Hindi -> Roman)',
  'English',
  'Punjabi',
  'Bengali',
  'Tamil',
  'Tanglish',
  'Telugu',
  'Marathi',
  'Gujarati',
  'Urdu',
  'Spanish',
  'Arabic',
  'French',
];

function formatShortTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export const SceneEditorScreen: React.FC<SceneEditorScreenProps> = ({
  onOpenExport,
}) => {
  const projectId = useEditorStore((s) => s.projectId);
  const projectTitle = useEditorStore((s) => s.projectTitle);
  const flowMode = useEditorStore((s) => s.flowMode);
  const aspectRatio = useEditorStore((s) => s.aspectRatio);
  const scriptMode = useEditorStore((s) => s.scriptMode);
  const clips = useEditorStore((s) => s.clips);
  const captions = useEditorStore((s) => s.captions);
  const captionStyle = useEditorStore((s) => s.captionStyle);
  const effects = useEditorStore((s) => s.effects);
  const stickers = useEditorStore((s) => s.stickers);
  const audio = useEditorStore((s) => s.audio);
  const wordsPerScene = useEditorStore((s) => s.wordsPerScene);
  const activeEditorTab = useEditorStore((s) => s.activeEditorTab);
  const activeAutoCaptionTab = useEditorStore((s) => s.activeAutoCaptionTab);
  const detectedSpeechStartSec = useEditorStore((s) => s.detectedSpeechStartSec);
  const safeZoneMode = useEditorStore((s) => s.safeZoneMode);
  const currentTime = useEditorStore((s) => s.currentTime);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const pastCount = useEditorStore((s) => s.past.length);
  const futureCount = useEditorStore((s) => s.future.length);

  const setScreen = useEditorStore((s) => s.setScreen);
  const setActiveEditorTab = useEditorStore((s) => s.setActiveEditorTab);
  const setActiveAutoCaptionTab = useEditorStore((s) => s.setActiveAutoCaptionTab);
  const snapSyncToSpeechOnset = useEditorStore((s) => s.snapSyncToSpeechOnset);
  const setSafeZoneMode = useEditorStore((s) => s.setSafeZoneMode);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setAspectRatio = useEditorStore((s) => s.setAspectRatio);
  const setScriptMode = useEditorStore((s) => s.setScriptMode);
  const setWordsPerScene = useEditorStore((s) => s.setWordsPerScene);
  const rebuildScenes = useEditorStore((s) => s.rebuildScenes);
  const resetWordsToStyle = useEditorStore((s) => s.resetWordsToStyle);
  const autoEmphasizeCaptions = useEditorStore((s) => s.autoEmphasizeCaptions);
  const addCaptionAtPlayhead = useEditorStore((s) => s.addCaptionAtPlayhead);
  const addWordToScene = useEditorStore((s) => s.addWordToScene);
  const reorderWordInScene = useEditorStore((s) => s.reorderWordInScene);
  const updateCaptionWord = useEditorStore((s) => s.updateCaptionWord);
  const updateSceneLyricsLine = useEditorStore((s) => s.updateSceneLyricsLine);
  const deleteWordFromScene = useEditorStore((s) => s.deleteWordFromScene);
  const deleteCaption = useEditorStore((s) => s.deleteCaption);
  const setCaptions = useEditorStore((s) => s.setCaptions);
  const updateCaptionStyle = useEditorStore((s) => s.updateCaptionStyle);
  const applyStylePreset = useEditorStore((s) => s.applyStylePreset);
  const addMediaClip = useEditorStore((s) => s.addMediaClip);
  const addEffect = useEditorStore((s) => s.addEffect);
  const deleteEffect = useEditorStore((s) => s.deleteEffect);
  const addSticker = useEditorStore((s) => s.addSticker);
  const deleteSticker = useEditorStore((s) => s.deleteSticker);
  const updateAudio = useEditorStore((s) => s.updateAudio);
  const saveDraftNow = useEditorStore((s) => s.saveDraftNow);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const getDuration = useEditorStore((s) => s.getDuration);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerWrapRef = useRef<HTMLDivElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null);
  const sfxFileRef = useRef<HTMLInputElement>(null);
  const mediaMapRef = useRef<Map<string, HTMLVideoElement | HTMLImageElement>>(
    new Map(),
  );
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgmErrorRef = useRef<boolean>(false);
  const playheadMsRef = useRef<number>(Math.round(currentTime * 1000));
  const wallAnchorRef = useRef<{wallNow: number; mediaMs: number}>({
    wallNow: typeof performance !== 'undefined' ? performance.now() : 0,
    mediaMs: Math.round(currentTime * 1000),
  });

  const [expandedSceneId, setExpandedSceneId] = useState<string | null>(
    captions[0]?.id ?? null,
  );
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [showSyncDrawer, setShowSyncDrawer] = useState(false);
  const [draftSavedToast, setDraftSavedToast] = useState(false);
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [quickLyricsDrafts, setQuickLyricsDrafts] = useState<Record<string, string>>({});
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(() =>
    audio.waveformPeaks && audio.waveformPeaks.length > 0
      ? audio.waveformPeaks
      : generateProceduralWaveformPeaks(140, audio.beatMarkers, 12),
  );

  const isAutoCap = flowMode === 'auto_captions';

  const duration = useMemo(
    () => getDuration(),
    [clips, captions, effects, getDuration],
  );

  const canvasSize = useMemo(() => {
    if (aspectRatio === '9:16') return {width: 540, height: 960};
    if (aspectRatio === '16:9') return {width: 960, height: 540};
    return {width: 720, height: 720};
  }, [aspectRatio]);

  // Preloaded fonts hook placed below renderCanvasAtMs

  // Keep media elements mounted cleanly
  useEffect(() => {
    const map = mediaMapRef.current;
    const ids = new Set(clips.map((c) => c.id));
    for (const [id, el] of map.entries()) {
      if (!ids.has(id)) {
        if (el instanceof HTMLVideoElement) {
          el.pause();
          el.src = '';
        }
        map.delete(id);
      }
    }
    for (const clip of clips) {
      if (
        clip.mediaKind === 'solid' ||
        !clip.sourceUrl ||
        clip.sourceUrl.startsWith('procedural://')
      ) {
        continue;
      }
      if (map.has(clip.id)) continue;
      if (clip.mediaKind === 'image') {
        const img = new Image();
        img.src = clip.sourceUrl;
        map.set(clip.id, img);
      } else if (clip.mediaKind === 'video') {
        const vid = document.createElement('video');
        vid.src = clip.sourceUrl;
        vid.preload = 'auto';
        vid.playsInline = true;
        map.set(clip.id, vid);
      }
    }
  }, [clips]);

  // Load waveform peaks whenever active audio or clip source updates
  useEffect(() => {
    let active = true;
    if (audio.waveformPeaks && audio.waveformPeaks.length > 0) {
      setWaveformPeaks(audio.waveformPeaks);
      return;
    }
    const source =
      audio.bgmUrl ||
      (clips[0]?.sourceUrl && !clips[0].sourceUrl.startsWith('procedural://')
        ? clips[0].sourceUrl
        : null);
    extractWaveformPeaksFromUrl(source, 140, audio.beatMarkers, duration).then(
      (peaks) => {
        if (active) setWaveformPeaks(peaks);
      },
    );
    return () => {
      active = false;
    };
  }, [audio.bgmUrl, audio.waveformPeaks, audio.beatMarkers, clips, duration]);

  // Mount BGM / voice audio element with ready/error/seeked sync listeners
  useEffect(() => {
    if (!audio.bgmUrl || audio.bgmUrl.startsWith('procedural://')) {
      if (bgmAudioRef.current) {
        bgmAudioRef.current.pause();
        bgmAudioRef.current = null;
      }
      bgmErrorRef.current = false;
      return;
    }
    bgmErrorRef.current = false;
    const el = new Audio();
    el.preload = 'auto';
    el.loop = true;
    el.src = audio.bgmUrl;

    const handleReady = () => {
      const targetSec = playheadMsRef.current / 1000;
      const bgmDur =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : targetSec + 1;
      const wrapped = targetSec % Math.max(0.1, bgmDur);
      if (Math.abs(el.currentTime - wrapped) > 0.025) {
        try {
          el.currentTime = wrapped;
        } catch {
          // ignore
        }
      }
      if (useEditorStore.getState().isPlaying && el.paused) {
        el.play().catch(() => {});
      }
    };

    const handleError = () => {
      bgmErrorRef.current = true;
    };

    el.addEventListener('loadedmetadata', handleReady);
    el.addEventListener('canplay', handleReady);
    el.addEventListener('error', handleError);
    el.load();

    bgmAudioRef.current = el;
    return () => {
      el.removeEventListener('loadedmetadata', handleReady);
      el.removeEventListener('canplay', handleReady);
      el.removeEventListener('error', handleError);
      el.pause();
      el.src = '';
      if (bgmAudioRef.current === el) {
        bgmAudioRef.current = null;
      }
    };
  }, [audio.bgmUrl]);

  // Render helper at exact millisecond timestamp
  const renderCanvasAtMs = useCallback((exactMs: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const st = useEditorStore.getState();
    renderEditorFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      time: exactMs / 1000,
      timeMs: exactMs,
      aspectRatio: st.aspectRatio,
      scriptMode: st.scriptMode,
      clips: st.clips,
      captions: st.captions,
      captionStyle: st.captionStyle,
      effects: st.effects,
      stickers: st.stickers,
      beatMarkers: st.audio.beatMarkers,
      mediaElements: mediaMapRef.current,
      safeZoneMode: st.safeZoneMode,
      isExport: false,
    });
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      ensureGoogleFontLoaded(captionStyle.fontFamily),
      ensurePresetFontsLoaded(),
    ]).then(() => {
      if (active) renderCanvasAtMs(playheadMsRef.current);
    });
    return () => {
      active = false;
    };
  }, [captionStyle.fontFamily, captionStyle.presetId, renderCanvasAtMs]);

  // Read single source of truth hardware MediaPlayer position (ms) whenever audio/video is active
  const readHardwarePositionMs = useCallback((): {
    hasMediaSource: boolean;
    positionMs: number | null;
  } => {
    const st = useEditorStore.getState();
    let hasMediaSource = false;

    for (const clip of st.clips) {
      const el = mediaMapRef.current.get(clip.id);
      if (el instanceof HTMLVideoElement && !el.error) {
        hasMediaSource = true;
        if (el.seeking) {
          return {hasMediaSource: true, positionMs: null};
        }
        if (el.readyState >= 2) {
          const timelineSec =
            clip.timelineStart +
            (el.currentTime - clip.trimStart) / Math.max(0.25, clip.playbackRate);
          return {
            hasMediaSource: true,
            positionMs: Math.max(0, Math.round(timelineSec * 1000)),
          };
        }
      }
    }

    const bgm = bgmAudioRef.current;
    if (bgm && !bgmErrorRef.current) {
      hasMediaSource = true;
      if (bgm.seeking) {
        return {hasMediaSource: true, positionMs: null};
      }
      if (bgm.readyState >= 2) {
        return {
          hasMediaSource: true,
          positionMs: Math.max(0, Math.round(bgm.currentTime * 1000)),
        };
      }
    }

    return {hasMediaSource, positionMs: null};
  }, []);

  // Explicit zero-deadzone hardware seek helper — syncs store, <video>, <audio>, and canvas immediately
  const seekToTime = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(duration, targetSec));
      const targetMs = secToMs(clamped);
      playheadMsRef.current = targetMs;
      wallAnchorRef.current = {wallNow: performance.now(), mediaMs: targetMs};
      setCurrentTime(msToSec(targetMs));

      for (const clip of clips) {
        const el = mediaMapRef.current.get(clip.id);
        if (el instanceof HTMLVideoElement) {
          const clipRel = Math.max(
            clip.trimStart,
            Math.min(
              clip.trimEnd,
              (clamped - clip.timelineStart) * Math.max(0.25, clip.playbackRate) +
                clip.trimStart,
            ),
          );
          if (Number.isFinite(clipRel) && Math.abs(el.currentTime - clipRel) > 0.005) {
            try {
              el.currentTime = clipRel;
            } catch {
              // ignore unready video seek
            }
          }
        }
      }

      const bgm = bgmAudioRef.current;
      if (bgm) {
        const bgmDur =
          Number.isFinite(bgm.duration) && bgm.duration > 0 ? bgm.duration : duration;
        const nextBgm = clamped % Math.max(0.1, bgmDur);
        if (Math.abs(bgm.currentTime - nextBgm) > 0.005) {
          try {
            bgm.currentTime = nextBgm;
          } catch {
            // ignore
          }
        }
      }

      renderCanvasAtMs(targetMs);
    },
    [clips, duration, renderCanvasAtMs, setCurrentTime],
  );

  // Sync hardware play/pause cleanly with zero 250ms deadzone
  useEffect(() => {
    const tSec = useEditorStore.getState().currentTime;
    const tMs = secToMs(tSec);

    if (isPlaying) {
      playheadMsRef.current = tMs;
      wallAnchorRef.current = {wallNow: performance.now(), mediaMs: tMs};
    } else {
      const hw = readHardwarePositionMs();
      const snappedMs = hw.positionMs !== null ? hw.positionMs : playheadMsRef.current;
      playheadMsRef.current = snappedMs;
      wallAnchorRef.current = {wallNow: performance.now(), mediaMs: snappedMs};
      setCurrentTime(msToSec(snappedMs));
    }

    const activeSec = playheadMsRef.current / 1000;

    for (const clip of clips) {
      const el = mediaMapRef.current.get(clip.id);
      if (!(el instanceof HTMLVideoElement)) continue;
      el.muted = clip.muted;
      el.volume = Math.min(1, Math.max(0, clip.volume * audio.originalVolume));
      el.playbackRate = Math.max(0.25, clip.playbackRate);
      const clipRel = Math.max(
        clip.trimStart,
        Math.min(
          clip.trimEnd,
          (activeSec - clip.timelineStart) * Math.max(0.25, clip.playbackRate) +
            clip.trimStart,
        ),
      );

      if (isPlaying) {
        if (Math.abs(el.currentTime - clipRel) > 0.015) {
          try {
            el.currentTime = clipRel;
          } catch {
            // ignore
          }
        }
        if (el.paused) el.play().catch(() => {});
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - clipRel) > 0.015) {
          try {
            el.currentTime = clipRel;
          } catch {
            // ignore
          }
        }
      }
    }

    const bgm = bgmAudioRef.current;
    if (bgm) {
      bgm.volume = Math.min(1, Math.max(0, audio.bgmVolume));
      const bgmDur =
        Number.isFinite(bgm.duration) && bgm.duration > 0 ? bgm.duration : duration;
      const expected = activeSec % Math.max(0.1, bgmDur);
      if (isPlaying) {
        if (Math.abs(bgm.currentTime - expected) > 0.015) {
          try {
            bgm.currentTime = expected;
          } catch {
            // ignore
          }
        }
        if (bgm.paused) bgm.play().catch(() => {});
      } else {
        if (!bgm.paused) bgm.pause();
      }
    }

    renderCanvasAtMs(playheadMsRef.current);
  }, [
    isPlaying,
    clips,
    audio.bgmVolume,
    audio.originalVolume,
    duration,
    readHardwarePositionMs,
    renderCanvasAtMs,
    setCurrentTime,
  ]);

  // Exact Audio-Clock Locked Render Loop (immune to frame drops & buffer spin-up drift)
  useEffect(() => {
    let raf = 0;
    let lastStoreSyncWall = 0;

    const tick = (now: number) => {
      const st = useEditorStore.getState();
      let exactMs = secToMs(st.currentTime);

      if (st.isPlaying) {
        const durMs = Math.max(1000, secToMs(st.getDuration()));
        const hw = readHardwarePositionMs();

        if (hw.hasMediaSource) {
          // Single source of truth: MediaPlayer currentTime (ms).
          // While hardware audio buffer spins up (positionMs === null), hold cleanly instead of running dt ahead!
          exactMs = hw.positionMs !== null ? hw.positionMs : playheadMsRef.current;
        } else {
          // Procedural / no-audio mode: anchor to wall clock so FPS drops never slow down timing
          exactMs =
            wallAnchorRef.current.mediaMs +
            Math.max(0, Math.round(now - wallAnchorRef.current.wallNow));
        }

        if (exactMs >= durMs) {
          exactMs = 0;
          wallAnchorRef.current = {wallNow: now, mediaMs: 0};
          for (const clip of st.clips) {
            const el = mediaMapRef.current.get(clip.id);
            if (el instanceof HTMLVideoElement) {
              try {
                el.currentTime = clip.trimStart;
              } catch {
                // ignore
              }
            }
          }
          if (bgmAudioRef.current) {
            try {
              bgmAudioRef.current.currentTime = 0;
            } catch {
              // ignore
            }
          }
        }

        playheadMsRef.current = exactMs;
        if (exactMs === 0 || now - lastStoreSyncWall >= 25) {
          lastStoreSyncWall = now;
          st.setCurrentTime(msToSec(exactMs));
        }
      } else {
        playheadMsRef.current = exactMs;
        wallAnchorRef.current = {wallNow: now, mediaMs: exactMs};
      }

      renderCanvasAtMs(exactMs);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [readHardwarePositionMs, renderCanvasAtMs]);

  const handleUploadBgMedia = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const clipId = `clip_bg_${Date.now()}`;
    await saveMediaBlob(`clip_${clipId}`, file);
    const url = URL.createObjectURL(file);
    addMediaClip({
      id: clipId,
      name: file.name,
      sourceUrl: url,
      mediaKind: isVideo ? 'video' : 'image',
      sourceDuration: duration,
      trimStart: 0,
      trimEnd: duration,
      timelineStart: 0,
      playbackRate: 1,
      volume: 1,
      muted: false,
      width: 1080,
      height: 1920,
    });
    if (bgFileRef.current) bgFileRef.current.value = '';
  };

  const handleUploadSfx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      await saveMediaBlob(`bgm_${projectId}`, file);
    } catch {
      // ignore IndexedDB quota errors
    }
    try {
      const info = await probeAudioFile(file, url);
      updateAudio({
        bgmUrl: url,
        bgmName: file.name,
        bgmDuration: info.duration,
        beatMarkers: info.beatMarkers.length > 0 ? info.beatMarkers : audio.beatMarkers,
        waveformPeaks: info.waveformPeaks,
      });
    } catch {
      updateAudio({bgmUrl: url, bgmName: file.name, bgmDuration: duration});
    }
    if (sfxFileRef.current) sfxFileRef.current.value = '';
  };

  const handleTranslateCaptions = async (lang: string) => {
    if (captions.length === 0 || translatingLang) return;
    setTranslatingLang(lang);
    setTranslateError(null);
    try {
      const targetScript = lang.toLowerCase().includes('devanagari')
        ? 'devanagari'
        : 'hinglish';
      const items = await transliterateCaptionsBatch(
        captions,
        targetScript,
        lang,
      );
      if (items.length > 0) {
        const updated = captions.map((seg) => {
          const match = items.find((x) => x.id === seg.id);
          if (!match) return seg;
          const nextDeva = (match.devanagariText || seg.devanagariText).split(/\s+/);
          const nextHing = (match.hinglishText || seg.hinglishText).split(/\s+/);
          const wordCount = Math.max(seg.words.length, nextHing.length, 1);
          const span = Math.max(0.3, seg.end - seg.start);
          const perWord = span / wordCount;
          const rebuiltWords = Array.from({length: wordCount}, (_, idx) => {
            const orig = seg.words[idx];
            const hw = nextHing[idx] || orig?.hinglishWord || '';
            const dw = nextDeva[idx] || hw;
            const isKey =
              orig?.isKeyword ||
              match.keywords.some((k) => hw.toLowerCase().includes(k.toLowerCase()));
            return {
              id: orig?.id || `wt_${Date.now()}_${idx}`,
              hinglishWord: hw,
              devanagariWord: dw,
              start: orig?.start ?? Number((seg.start + idx * perWord).toFixed(2)),
              end: orig?.end ?? Number((seg.start + (idx + 1) * perWord).toFixed(2)),
              isKeyword: isKey,
              sizeMultiplier: orig?.sizeMultiplier ?? (isKey ? 3.2 : 2.0),
              wordColor: orig?.wordColor,
              emoji: orig?.emoji || '',
            };
          }).filter((w) => w.hinglishWord || w.devanagariWord);

          return {
            ...seg,
            hinglishText: match.hinglishText || seg.hinglishText,
            devanagariText: match.devanagariText || seg.devanagariText,
            suggestedEmoji: match.suggestedEmoji || seg.suggestedEmoji,
            words: rebuiltWords.length > 0 ? rebuiltWords : seg.words,
          };
        });
        setCaptions(updated);
        if (lang.toLowerCase().includes('devanagari') || lang === 'Hindi') {
          setScriptMode('devanagari');
        } else {
          setScriptMode('hinglish');
        }
      }
    } catch (err: unknown) {
      setTranslateError(
        err instanceof Error ? err.message : 'Translation request failed.',
      );
    } finally {
      setTranslatingLang(null);
    }
  };

  const syncOffset = captionStyle.audioSyncOffset ?? 0;
  const syncOffsetMs = Math.round(syncOffset * 1000);

  return (
    <div className="min-h-screen w-full max-w-md lg:max-w-7xl mx-auto overflow-x-clip box-border flex flex-col bg-white">
      {/* TOP BAR */}
      <header className="sticky top-0 z-50 w-full max-w-full h-12 px-2.5 sm:px-4 bg-white border-b border-[#E5E7EB] flex items-center justify-between gap-2 box-border">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setShowCloseModal(true)}
            aria-label="Back"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="font-display font-extrabold text-sm sm:text-base tf-gradient-text tracking-tight truncate">
              {isAutoCap ? projectTitle || 'Auto Captions' : 'Kinecutter'}
            </div>
            {isAutoCap && (
              <div className="text-[10px] font-mono text-[#64748B] tabular-nums">
                {formatShortTime(duration)} · {captions.length} lines
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={undo}
            disabled={pastCount === 0}
            aria-label="Undo"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#475569] hover:text-[#0F172A] disabled:opacity-30"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={futureCount === 0}
            aria-label="Redo"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#475569] hover:text-[#0F172A] disabled:opacity-30"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          {isAutoCap && (
            <button
              type="button"
              onClick={() =>
                setSafeZoneMode(safeZoneMode === 'reels' ? 'none' : 'reels')
              }
              title="Toggle Reels / Shorts Safe Zone"
              className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium ${
                safeZoneMode !== 'none'
                  ? 'bg-[#ECFEFF] border-[#06B6D4] text-[#0891B2]'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Safe</span>
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await saveDraftNow();
              setDraftSavedToast(true);
              setTimeout(() => setDraftSavedToast(false), 1600);
            }}
            aria-label="Save Draft"
            title="Save Draft"
            className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#7C3AED]"
          >
            {draftSavedToast ? (
              <Check className="w-4 h-4" />
            ) : (
              <Save className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              isAutoCap
                ? 'tf-gradient-bg text-white shadow-sm hover:opacity-95'
                : 'tf-gradient-bg text-white shadow-sm hover:opacity-95'
            }`}
          >
            Export
          </button>
        </div>
      </header>

      {/* RESPONSIVE SPLIT WORKSPACE (Strictly locked mobile width, 2-column Studio on Desktop) */}
      <div className="flex-1 w-full min-w-0 max-w-full overflow-x-clip box-border grid grid-cols-1 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: STICKY PLAYER + WAVEFORM SCRUBBER + SYNC OFFSET */}
        <div
          ref={playerWrapRef}
          className="sticky top-12 z-40 lg:col-span-5 w-full min-w-0 max-w-full overflow-x-clip box-border px-3 sm:px-4 pt-2 pb-1.5 bg-[#F8FAFC] border-b lg:border-b-0 lg:border-r border-[#E2E8F0] shadow-sm lg:shadow-none flex flex-col"
        >
          <div className="relative w-full flex items-center justify-center rounded-2xl overflow-hidden bg-[#0F172A] border border-[#E2E8F0] max-h-[215px] sm:max-h-[250px] lg:max-h-[380px] shadow-sm">
            <canvas
              ref={canvasRef}
              width={canvasSize.width}
              height={canvasSize.height}
              className={`max-h-[211px] sm:max-h-[246px] lg:max-h-[372px] max-w-full object-contain touch-none select-none ${
                aspectRatio === '16:9' ? 'w-full aspect-video' : 'w-auto h-auto'
              }`}
            />

            {syncOffsetMs !== 0 && (
              <span className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-white/95 border border-[#E2E8F0] text-[10px] font-mono font-bold text-[#7C3AED] tabular-nums shadow-sm">
                Sync {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
              </span>
            )}

            <button
              type="button"
              onClick={() =>
                playerWrapRef.current?.requestFullscreen?.().catch(() => {})
              }
              aria-label="Fullscreen preview"
              className="absolute bottom-2 right-2 w-8 h-8 rounded-lg bg-black/55 border border-white/15 flex items-center justify-center text-white"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Play/Pause + Quick Controls + KineCut-style Responsive Audio Waveform */}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-full tf-gradient-bg text-white flex items-center justify-center shrink-0 hover:opacity-95 transition-opacity duration-150"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#475569]">
                {formatShortTime(currentTime)} / {formatShortTime(duration)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {detectedSpeechStartSec !== null && detectedSpeechStartSec > 0.25 && (
                <button
                  type="button"
                  onClick={snapSyncToSpeechOnset}
                  title={`Snap words to vocal start (${detectedSpeechStartSec.toFixed(2)}s)`}
                  className="px-2 py-1 rounded-lg bg-[#ECFEFF] border border-[#06B6D4]/40 text-[10px] font-mono font-bold text-[#0891B2] hover:bg-[#CFFAFE]"
                >
                  Snap Onset
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSyncDrawer((v) => !v)}
                title="Manual Audio Sync Offset (-500ms to +500ms)"
                className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold tabular-nums shrink-0 transition-colors ${
                  showSyncDrawer || syncOffsetMs !== 0
                    ? 'bg-[#F5F3FF] border-[#8B5CF6] text-[#7C3AED]'
                    : 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {syncOffsetMs === 0
                  ? 'Sync 0ms'
                  : syncOffsetMs > 0
                    ? `+${syncOffsetMs}ms`
                    : `${syncOffsetMs}ms`}
              </button>
            </div>
          </div>

          <WaveformTimeline
            peaks={waveformPeaks}
            duration={duration}
            currentTime={currentTime}
            beatMarkers={audio.beatMarkers}
            captions={captions}
            trackName={audio.bgmName || projectTitle}
            syncOffsetMs={syncOffsetMs}
            onScrubStart={() => setIsPlaying(false)}
            onSeek={(sec) => seekToTime(sec)}
          />

          {/* Inline Manual Sync Offset Slider (-500ms to +500ms) */}
          {showSyncDrawer && (
            <div className="mt-1.5 rounded-xl bg-white border border-[#E2E8F0] px-2.5 py-1.5 space-y-1 max-w-full overflow-hidden">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="font-mono uppercase tracking-wider text-[#7C3AED] font-bold">
                  Sync Offset (-500ms .. +500ms)
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                    {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCaptionStyle({audioSyncOffset: 0})}
                    className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[10px] font-mono text-[#7C3AED] hover:text-[#0F172A]"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateCaptionStyle({
                      audioSyncOffset: Number(
                        Math.max(-0.5, Math.min(0.5, (syncOffsetMs - 50) / 1000)).toFixed(3),
                      ),
                    })
                  }
                  className="px-2 py-1 rounded-md bg-white border border-[#E2E8F0] font-mono text-[10px] text-[#334155]"
                >
                  -50ms
                </button>
                <input
                  type="range"
                  min={-500}
                  max={500}
                  step={10}
                  value={Math.max(-500, Math.min(500, syncOffsetMs))}
                  onChange={(e) =>
                    updateCaptionStyle({
                      audioSyncOffset: Number((Number(e.target.value) / 1000).toFixed(3)),
                    })
                  }
                  aria-label="Audio sync offset in milliseconds"
                  className="flex-1 h-1.5 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateCaptionStyle({
                      audioSyncOffset: Number(
                        Math.max(-0.5, Math.min(0.5, (syncOffsetMs + 50) / 1000)).toFixed(3),
                      ),
                    })
                  }
                  className="px-2 py-1 rounded-md bg-white border border-[#E2E8F0] font-mono text-[10px] text-[#334155]"
                >
                  +50ms
                </button>
              </div>
            </div>
          )}

        </div>

        {/* RIGHT COLUMN: TABS & WORKSPACE PANELS */}
        <div className="lg:col-span-7 w-full min-w-0 max-w-full flex-1 flex flex-col bg-white overflow-x-clip box-border relative z-10">
          {/* Slim Scrollable Tab Bar (isolated horizontal scroll) */}
          <div className="flex items-center gap-1 overflow-x-auto overscroll-x-contain no-scrollbar touch-pan-x w-full max-w-full box-border px-2.5 py-1.5 border-b border-[#E2E8F0] bg-white">
            {isAutoCap
              ? AUTO_CAPTION_TABS.map((tab) => {
                  const active = activeAutoCaptionTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveAutoCaptionTab(tab.id)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'tf-gradient-bg text-white shadow-sm'
                          : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  );
                })
              : EDITOR_TABS.map((tab) => {
                  const active = activeEditorTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveEditorTab(tab.id)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'tf-gradient-bg text-white shadow-sm'
                          : 'bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
          </div>

          {/* PANEL BODY */}
          <div className="flex-1 w-full min-w-0 max-w-full overflow-x-clip box-border px-3.5 py-4 pb-16 space-y-4">
            {/* ==================== AUTO CAPTIONS MODE (STYLES, EDIT & TRANSLATE) ==================== */}
            {isAutoCap && activeAutoCaptionTab === 'styles' && (
              <div className="space-y-3">
                <div className="text-[11px] font-mono tracking-wider text-[#64748B] uppercase">
                  Active Style Preset
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {KINECUT_STYLE_PRESETS.map((preset) => {
                    const selected = captionStyle.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyStylePreset(preset.id)}
                        className={`rounded-2xl overflow-hidden border text-left transition-all ${
                          selected
                            ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30'
                            : 'border-[#E2E8F0]'
                        }`}
                      >
                        <div
                          style={{backgroundColor: preset.cardBg}}
                          className="h-24 px-3 flex flex-col items-center justify-center text-center"
                        >
                          {preset.previewLines.map((ln, idx) => (
                            <span
                              key={idx}
                              style={{
                                fontFamily: `"${ln.fontFamily}", sans-serif`,
                                color: ln.color,
                              }}
                              className={`text-xs font-bold leading-tight truncate max-w-full ${
                                ln.italic ? 'italic' : ''
                              } ${ln.uppercase ? 'uppercase' : ''}`}
                            >
                              {ln.text}
                            </span>
                          ))}
                        </div>
                        <div className="px-3 py-2 bg-[#F8FAFC] flex items-center justify-between gap-2 text-xs font-semibold text-[#0F172A]">
                          <span className="truncate">{preset.name}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isAutoCap && activeAutoCaptionTab === 'edit' && (
              <div className="space-y-3 text-xs">
                {/* Quick Audio Sync Offset Card (ms precision) */}
                <div className="tf-card rounded-2xl p-3 space-y-2 border border-[#8B5CF6]/35">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase text-[#7C3AED] font-bold">
                      Audio Sync Offset (-500ms .. +500ms)
                    </span>
                    <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                      {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-500}
                    max={500}
                    step={10}
                    value={Math.max(-500, Math.min(500, syncOffsetMs))}
                    onChange={(e) =>
                      updateCaptionStyle({
                        audioSyncOffset: Number((Number(e.target.value) / 1000).toFixed(3)),
                      })
                    }
                    className="w-full"
                  />
                  <div className="flex items-center gap-1.5">
                    {[-100, -25, 25, 100].map((deltaMs) => (
                      <button
                        key={deltaMs}
                        type="button"
                        onClick={() =>
                          updateCaptionStyle({
                            audioSyncOffset: Number(
                              Math.max(-0.5, Math.min(0.5, (syncOffsetMs + deltaMs) / 1000)).toFixed(3),
                            ),
                          })
                        }
                        className="flex-1 py-1.5 rounded-lg bg-white border border-[#E2E8F0] font-mono text-[11px] text-[#0F172A]"
                      >
                        {deltaMs > 0 ? `+${deltaMs}ms` : `${deltaMs}ms`}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={snapSyncToSpeechOnset}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F5F3FF] border border-[#8B5CF6]/40 text-[#7C3AED] font-semibold text-[11px] whitespace-nowrap"
                    >
                      Auto-Snap
                    </button>
                  </div>
                </div>

                {/* Action Row: Add words + Auto-emphasize */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => addCaptionAtPlayhead()}
                    className="py-2.5 px-3 rounded-xl bg-[#ECFEFF] border border-[#CFFAFE] text-[#0891B2] font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add at {formatShortTime(currentTime)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={autoEmphasizeCaptions}
                    className="py-2.5 px-3 rounded-xl bg-[#F5F3FF] border border-[#CBD5E1] text-[#7C3AED] font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto-emphasize</span>
                  </button>
                </div>

                {/* Caption Segment Cards */}
                <div className="space-y-2">
                  {captions.map((seg, sIdx) => (
                    <div
                      key={seg.id}
                      className="tf-card rounded-2xl p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            seekToTime(Math.max(0, seg.start + syncOffset + 0.02));
                          }}
                          className="text-[11px] font-mono text-[#0891B2] hover:underline"
                        >
                          Line {sIdx + 1} · {seg.start.toFixed(2)}s – {seg.end.toFixed(2)}s
                        </button>
                        {captions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => deleteCaption(seg.id)}
                            className="p-1 text-[#64748B] hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {seg.words.map((wd) => {
                          const val =
                            scriptMode === 'devanagari'
                              ? wd.devanagariWord
                              : wd.hinglishWord;
                          return (
                            <div
                              key={wd.id}
                              className={`flex items-center gap-1 rounded-lg px-2 py-1 border ${
                                wd.isKeyword
                                  ? 'bg-[#ECFEFF] border-[#06B6D4]/50'
                                  : 'bg-[#F8FAFC] border-[#E2E8F0]'
                              }`}
                            >
                              <input
                                type="text"
                                value={val}
                                onChange={(e) =>
                                  updateCaptionWord(seg.id, wd.id, {
                                    [scriptMode === 'devanagari'
                                      ? 'devanagariWord'
                                      : 'hinglishWord']: e.target.value,
                                  })
                                }
                                style={{width: `${Math.max(3, val.length + 1)}ch`}}
                                className="bg-transparent text-xs font-medium text-[#0F172A] outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateCaptionWord(seg.id, wd.id, {
                                    isKeyword: !wd.isKeyword,
                                    sizeMultiplier: !wd.isKeyword ? 3.3 : 2.0,
                                  })
                                }
                                className={
                                  wd.isKeyword ? 'text-[#FACC15]' : 'text-[#94A3B8]'
                                }
                                title="Emphasize word"
                              >
                                <Star
                                  className={`w-3 h-3 ${
                                    wd.isKeyword ? 'fill-current' : ''
                                  }`}
                                />
                              </button>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => addWordToScene(seg.id)}
                          className="px-2 py-1 rounded-lg border border-dashed border-[#E2E8F0] text-[11px] text-[#64748B] hover:text-[#0F172A]"
                        >
                          + word
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isAutoCap && activeAutoCaptionTab === 'translate' && (
              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono uppercase text-[#64748B]">
                    Instant Dual-Script Toggle
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setScriptMode('hinglish')}
                      className={`py-2.5 rounded-xl font-semibold ${
                        scriptMode === 'hinglish'
                          ? 'tf-gradient-bg text-white shadow-sm'
                          : 'bg-white border border-[#E2E8F0] text-[#475569]'
                      }`}
                    >
                      Hinglish (Roman)
                    </button>
                    <button
                      type="button"
                      onClick={() => setScriptMode('devanagari')}
                      className={`py-2.5 rounded-xl font-semibold ${
                        scriptMode === 'devanagari'
                          ? 'tf-gradient-bg text-white shadow-sm'
                          : 'bg-white border border-[#E2E8F0] text-[#475569]'
                      }`}
                    >
                      हिंदी (Devanagari)
                    </button>
                  </div>
                </div>

                {translateError && (
                  <p className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 text-xs">
                    {translateError}
                  </p>
                )}

                <div className="space-y-2">
                  <span className="text-[11px] font-mono uppercase text-[#64748B]">
                    AI Translate Captions To
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {TRANSLATE_QUICK_LANGUAGES.map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        disabled={Boolean(translatingLang)}
                        onClick={() => handleTranslateCaptions(lang)}
                        className="py-2.5 px-3 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#8B5CF6] text-left font-medium text-[#0F172A] flex items-center justify-between gap-2 disabled:opacity-60"
                      >
                        <span className="truncate">{lang}</span>
                        {translatingLang === lang && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0891B2] shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <select
                  onChange={(e) => {
                    if (e.target.value) handleTranslateCaptions(e.target.value);
                  }}
                  defaultValue=""
                  className="w-full rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2.5 text-xs text-[#0F172A]"
                >
                  <option value="" disabled>
                    More languages ({SUPPORTED_LANGUAGES.length})...
                  </option>
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* ==================== KINETIC TYPOGRAPHY MODE (6 TABS) ==================== */}
            {/* TAB 1: SCENES ACCORDION + WORD MULTIPLIER ROWS */}
            {!isAutoCap && activeEditorTab === 'scenes' && (
              <div className="space-y-3">
                {captions.length > 0 && (
                  <div className="rounded-2xl tf-card overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#FFF5F8]/70 flex items-center justify-between gap-2">
                      <span className="text-xs font-display font-bold text-[#0F172A]">
                        Edit Lyrics
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        Fix any word before rendering
                      </span>
                    </div>
                    <div className="divide-y divide-[#E2E8F0] max-h-56 overflow-y-auto">
                      {captions.map((scene, sIdx) => {
                        const storeLine =
                          scriptMode === 'devanagari'
                            ? scene.devanagariText
                            : scene.hinglishText;
                        const val =
                          quickLyricsDrafts[scene.id] !== undefined
                            ? quickLyricsDrafts[scene.id]
                            : storeLine;
                        return (
                          <div
                            key={`quick_${scene.id}`}
                            className="px-3 py-2 flex items-center gap-2.5 bg-white"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedSceneId(scene.id);
                                setIsPlaying(false);
                                seekToTime(Math.max(0, scene.start + syncOffset + 0.03));
                              }}
                              className="text-[11px] font-mono tabular-nums text-[#64748B] hover:text-[#BE0E54] w-12 text-left shrink-0"
                            >
                              #{sIdx + 1} {scene.start.toFixed(1)}s
                            </button>
                            <input
                              type="text"
                              value={val}
                              onFocus={() => {
                                setIsPlaying(false);
                                seekToTime(Math.max(0, scene.start + syncOffset + 0.03));
                              }}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setQuickLyricsDrafts((prev) => ({
                                  ...prev,
                                  [scene.id]: nextVal,
                                }));
                                if (nextVal.trim() && !/\s$/.test(nextVal)) {
                                  updateSceneLyricsLine(scene.id, nextVal, scriptMode);
                                }
                              }}
                              onBlur={() => {
                                const draft = quickLyricsDrafts[scene.id];
                                if (draft !== undefined) {
                                  if (draft.trim()) {
                                    updateSceneLyricsLine(scene.id, draft, scriptMode);
                                  }
                                  setQuickLyricsDrafts((prev) => {
                                    const copy = {...prev};
                                    delete copy[scene.id];
                                    return copy;
                                  });
                                }
                              }}
                              placeholder="Enter poetic lyric line..."
                              className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#DB2777]"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {captions.map((scene, sIdx) => {
                  const isOpen = expandedSceneId === scene.id;
                  const sceneDur = Math.max(0.2, scene.end - scene.start);
                  return (
                    <div
                      key={scene.id}
                      className="rounded-2xl tf-card overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedSceneId(isOpen ? null : scene.id);
                          setIsPlaying(false);
                          seekToTime(Math.max(0, scene.start + syncOffset + 0.03));
                        }}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
                      >
                        <div>
                          <div className="font-display font-bold text-sm text-[#0F172A]">
                            Scene {sIdx + 1}
                          </div>
                          <div className="text-xs text-[#64748B] font-mono tabular-nums mt-0.5">
                            {scene.words.length} words · {sceneDur.toFixed(1)}s
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {captions.length > 1 && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteCaption(scene.id);
                              }}
                              className="p-1.5 text-[#64748B] hover:text-rose-600"
                              title="Delete scene"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-[#64748B]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#64748B]" />
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-3 pb-3 space-y-2 border-t border-[#E2E8F0] pt-2.5">
                          {scene.words.map((wd, wIdx) => {
                            const wordVal =
                              scriptMode === 'devanagari'
                                ? wd.devanagariWord
                                : wd.hinglishWord;

                            return (
                              <div key={wd.id} className="space-y-1.5">
                                <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-2 py-2">
                                  <GripVertical className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />

                                  {/* Reorder Up/Down */}
                                  <div className="flex flex-col shrink-0">
                                    <button
                                      type="button"
                                      disabled={wIdx === 0}
                                      onClick={() =>
                                        reorderWordInScene(scene.id, wIdx, wIdx - 1)
                                      }
                                      aria-label="Move word up"
                                      className="text-[#64748B] hover:text-[#0F172A] disabled:opacity-25"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={wIdx === scene.words.length - 1}
                                      onClick={() =>
                                        reorderWordInScene(scene.id, wIdx, wIdx + 1)
                                      }
                                      aria-label="Move word down"
                                      className="text-[#64748B] hover:text-[#0F172A] disabled:opacity-25"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                  </div>

                                  <input
                                    type="text"
                                    value={wordVal}
                                    onFocus={() => {
                                      setIsPlaying(false);
                                      seekToTime(Math.max(0, wd.start + syncOffset + 0.02));
                                    }}
                                    onChange={(e) =>
                                      updateCaptionWord(scene.id, wd.id, {
                                        [scriptMode === 'devanagari'
                                          ? 'devanagariWord'
                                          : 'hinglishWord']: e.target.value,
                                      })
                                    }
                                    className="flex-1 min-w-0 bg-transparent text-sm font-medium text-[#0F172A] outline-none"
                                  />

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextOn = !wd.isKeyword;
                                      if (nextOn) {
                                        scene.words.forEach((other) => {
                                          if (other.id !== wd.id && other.isKeyword) {
                                            updateCaptionWord(scene.id, other.id, {
                                              isKeyword: false,
                                              sizeMultiplier: 2.0,
                                            });
                                          }
                                        });
                                      }
                                      updateCaptionWord(scene.id, wd.id, {
                                        isKeyword: nextOn,
                                        sizeMultiplier: nextOn ? 3.8 : 2.0,
                                      });
                                    }}
                                    aria-label="Make word hero BIG"
                                    title={wd.isKeyword ? 'Hero word (click to unstar)' : 'Make this word BIG hero'}
                                    className={`p-1.5 rounded-lg transition-colors ${
                                      wd.isKeyword
                                        ? 'bg-[#FFF1F2] text-[#BE0E54]'
                                        : 'text-[#64748B] hover:text-[#475569]'
                                    }`}
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${
                                        wd.isKeyword ? 'fill-current' : ''
                                      }`}
                                    />
                                  </button>

                                  {scene.words.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        deleteWordFromScene(scene.id, wd.id)
                                      }
                                      aria-label="Delete word"
                                      className="p-1 text-[#64748B] hover:text-rose-600"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => addWordToScene(scene.id)}
                            className="w-full py-2.5 rounded-xl border border-dashed border-[#CBD5E1] hover:border-[#8B5CF6] text-xs font-semibold text-[#64748B] hover:text-[#7C3AED] flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Word</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => addCaptionAtPlayhead()}
                  className="w-full py-3 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-semibold text-[#7C3AED] flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Scene</span>
                </button>
              </div>
            )}

            {/* TAB 2: OVERLAYS & VIRAL EFFECTS */}
            {!isAutoCap && activeEditorTab === 'overlays' && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      addSticker({
                        id: `stk_${Date.now()}`,
                        kind: 'emoji',
                        content: '🔥',
                        start: currentTime,
                        end: currentTime + 3,
                        x: 0.5,
                        y: 0.28,
                        scale: 1,
                        rotation: 0,
                        color: '#FFFFFF',
                        bgColor: '#2563EB',
                        fontFamily: 'Outfit',
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A]"
                  >
                    + Emoji
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addSticker({
                        id: `stk_${Date.now()}`,
                        kind: 'badge',
                        content: 'FOLLOW FOR MORE',
                        start: currentTime,
                        end: currentTime + 3,
                        x: 0.5,
                        y: 0.2,
                        scale: 1,
                        rotation: 0,
                        color: '#FFFFFF',
                        bgColor: '#2563EB',
                        fontFamily: 'Outfit',
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A]"
                  >
                    + Badge
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addEffect({
                        id: `fx_${Date.now()}`,
                        type: 'newspaper_match_cut',
                        label: 'Newspaper Match Cut',
                        start: currentTime,
                        end: currentTime + 2.5,
                        intensity: 0.9,
                        newspaper: {
                          paperName: 'THE DAILY CHRONICLE',
                          dateLabel: 'BREAKING · 2026',
                          headline: 'PLOT TWIST GOES VIRAL',
                          subhead: 'Kinetic captions skyrocket retention.',
                          highlightPhrase: 'PLOT TWIST',
                          highlightColor: '#FACC15',
                          paperTone: 'vintage',
                        },
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#FACC15]"
                  >
                    + Newspaper Cut
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addEffect({
                        id: `fx_${Date.now()}`,
                        type: 'flight_map',
                        label: 'Animated Flight Map',
                        start: currentTime,
                        end: currentTime + 3.2,
                        intensity: 0.95,
                        flightMap: {
                          fromLabel: 'DEL · Delhi',
                          fromX: 0.72,
                          fromY: 0.56,
                          toLabel: 'DXB · Dubai',
                          toX: 0.28,
                          toY: 0.36,
                          routeColor: '#2563EB',
                          showCoordinates: true,
                          theme: 'dark_radar',
                        },
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0891B2]"
                  >
                    + Flight Map
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addEffect({
                        id: `fx_${Date.now()}`,
                        type: 'beat_zoom',
                        label: 'Beat Zoom',
                        start: currentTime,
                        end: currentTime + 2,
                        intensity: 0.8,
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#7C3AED]"
                  >
                    + Beat Zoom
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addEffect({
                        id: `fx_${Date.now()}`,
                        type: 'glitch',
                        label: 'Glitch',
                        start: currentTime,
                        end: currentTime + 1.5,
                        intensity: 0.85,
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#FB7185]"
                  >
                    + Glitch
                  </button>
                </div>

                {effects.length === 0 && stickers.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#64748B]">
                    No overlays yet. Tap any button above to add at{' '}
                    {currentTime.toFixed(1)}s.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {effects.map((fx) => (
                      <div
                        key={fx.id}
                        className="p-3 rounded-2xl tf-card flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#0F172A]">
                            {fx.label}
                          </div>
                          <div className="text-[11px] font-mono text-[#64748B]">
                            {fx.start.toFixed(1)}s – {fx.end.toFixed(1)}s
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteEffect(fx.id)}
                          className="p-1.5 text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    {stickers.map((st) => (
                      <div
                        key={st.id}
                        className="p-3 rounded-2xl tf-card flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-semibold text-[#0F172A]">
                          {st.content}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteSticker(st.id)}
                          className="p-1.5 text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: CONFIG (Matches Recording 02:09–02:13 with AUDIO SYNC OFFSET & WORD GAP) */}
            {!isAutoCap && activeEditorTab === 'config' && (
              <div className="space-y-5 text-xs">
                {/* AUDIO SYNC OFFSET (-500ms to +500ms fine slider + ms nudges) */}
                <div className="tf-card rounded-2xl p-4 space-y-3 border border-[#8B5CF6]/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono tracking-wider text-[#7C3AED] font-bold uppercase">
                      Audio Sync Offset
                    </span>
                    <span className="font-mono font-bold text-sm text-[#0F172A] tabular-nums">
                      {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateCaptionStyle({
                          audioSyncOffset: Number(
                            Math.max(-0.5, (syncOffsetMs - 100) / 1000).toFixed(3),
                          ),
                        })
                      }
                      className="py-2 rounded-xl bg-white border border-[#E2E8F0] font-mono font-bold text-[11px] text-[#0F172A]"
                    >
                      -100ms
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCaptionStyle({
                          audioSyncOffset: Number(
                            Math.max(-0.5, (syncOffsetMs - 25) / 1000).toFixed(3),
                          ),
                        })
                      }
                      className="py-2 rounded-xl bg-white border border-[#E2E8F0] font-mono font-bold text-[11px] text-[#0F172A]"
                    >
                      -25ms
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCaptionStyle({audioSyncOffset: 0})}
                      className="py-2 rounded-xl bg-white border border-[#8B5CF6]/40 font-mono text-[11px] text-[#7C3AED]"
                    >
                      0ms
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCaptionStyle({
                          audioSyncOffset: Number(
                            Math.min(0.5, (syncOffsetMs + 25) / 1000).toFixed(3),
                          ),
                        })
                      }
                      className="py-2 rounded-xl bg-white border border-[#E2E8F0] font-mono font-bold text-[11px] text-[#0F172A]"
                    >
                      +25ms
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCaptionStyle({
                          audioSyncOffset: Number(
                            Math.min(0.5, (syncOffsetMs + 100) / 1000).toFixed(3),
                          ),
                        })
                      }
                      className="py-2 rounded-xl bg-white border border-[#E2E8F0] font-mono font-bold text-[11px] text-[#0F172A]"
                    >
                      +100ms
                    </button>
                  </div>

                  <input
                    type="range"
                    min={-500}
                    max={500}
                    step={10}
                    value={Math.max(-500, Math.min(500, syncOffsetMs))}
                    onChange={(e) =>
                      updateCaptionStyle({
                        audioSyncOffset: Number((Number(e.target.value) / 1000).toFixed(3)),
                      })
                    }
                    className="w-full"
                  />

                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    <span>+500ms moves text later · −500ms earlier</span>
                    <button
                      type="button"
                      onClick={snapSyncToSpeechOnset}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F5F3FF] border border-[#8B5CF6]/40 text-[#7C3AED] font-semibold whitespace-nowrap"
                    >
                      Auto-Snap
                      {detectedSpeechStartSec !== null
                        ? ` (${Math.round(detectedSpeechStartSec * 1000)}ms)`
                        : ''}
                    </button>
                  </div>
                </div>

                {/* FRAME RATIO (16:9 RECTANGLE DEFAULT) */}
                <div className="space-y-2">
                  <div className="text-[11px] font-mono tracking-wider text-[#64748B] uppercase">
                    Video Frame Size
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {(
                      [
                        {id: '16:9', label: '16:9 Rectangle'},
                        {id: '9:16', label: '9:16 Vertical'},
                        {id: '1:1', label: '1:1 Square'},
                      ] as Array<{id: AspectRatio; label: string}>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAspectRatio(opt.id)}
                        className={`py-2 px-2 rounded-xl font-semibold text-[11px] ${
                          aspectRatio === opt.id
                            ? 'bg-[#F5F3FF] border border-[#8B5CF6] text-[#7C3AED]'
                            : 'bg-white border border-[#E2E8F0] text-[#64748B]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* HERO TEXT SIZE & MOTION REVEAL (KineCut smooth controls) */}
                <div className="tf-card rounded-2xl p-4 space-y-3 border border-[#E2E8F0]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono tracking-wider text-[#64748B] font-bold uppercase">
                      Text &amp; Hero Size
                    </span>
                    <span className="font-mono font-bold text-xs text-[#0F172A] tabular-nums">
                      {Math.round(captionStyle.fontSize)}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={108}
                    step={2}
                    value={Math.max(40, Math.min(108, captionStyle.fontSize || 66))}
                    onChange={(e) =>
                      updateCaptionStyle({fontSize: Number(e.target.value)})
                    }
                    className="w-full"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      {label: 'Compact', size: 50},
                      {label: 'Normal', size: 66},
                      {label: 'Big', size: 80},
                      {label: 'XL Punch', size: 96},
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => updateCaptionStyle({fontSize: opt.size})}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold transition-all ${
                          Math.abs((captionStyle.fontSize || 66) - opt.size) <= 4
                            ? 'bg-[#F5F3FF] border border-[#8B5CF6] text-[#7C3AED]'
                            : 'bg-white border border-[#E2E8F0] text-[#475569]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
                    <div className="text-[11px] font-mono tracking-wider text-[#64748B] uppercase">
                      Word Reveal &amp; Speed
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          {id: 'reveal', label: 'Reveal (Beat)'},
                          {id: 'fade', label: 'Soft Fade'},
                          {id: 'all', label: 'Always On'},
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateCaptionStyle({motionRevealMode: m.id})}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold ${
                            captionStyle.motionRevealMode === m.id
                              ? 'bg-[#F5F3FF] border border-[#8B5CF6] text-[#7C3AED]'
                              : 'bg-white border border-[#E2E8F0] text-[#475569]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['slow', 'normal', 'fast'] as const).map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => updateCaptionStyle({motionSpeed: spd})}
                          className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize ${
                            captionStyle.motionSpeed === spd
                              ? 'bg-[#0F172A] text-white'
                              : 'bg-white border border-[#E2E8F0] text-[#475569]'
                          }`}
                        >
                          {spd}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* SCRIPT LANGUAGE */}
                <div className="space-y-2">
                  <div className="text-[11px] font-mono tracking-wider text-[#64748B] uppercase">
                    Script Language
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setScriptMode('hinglish')}
                      className={`py-2 rounded-xl font-semibold ${
                        scriptMode === 'hinglish'
                          ? 'bg-[#F5F3FF] border border-[#8B5CF6] text-[#7C3AED]'
                          : 'bg-white border border-[#E2E8F0] text-[#64748B]'
                      }`}
                    >
                      Hinglish (Roman)
                    </button>
                    <button
                      type="button"
                      onClick={() => setScriptMode('devanagari')}
                      className={`py-2 rounded-xl font-semibold ${
                        scriptMode === 'devanagari'
                          ? 'bg-[#F5F3FF] border border-[#8B5CF6] text-[#7C3AED]'
                          : 'bg-white border border-[#E2E8F0] text-[#64748B]'
                      }`}
                    >
                      हिंदी (Devanagari)
                    </button>
                  </div>
                </div>

                {/* AUTO EMOJIS DENSITY */}
                <div className="space-y-2">
                  <div className="text-[11px] font-mono tracking-wider text-[#64748B] uppercase">
                    Auto Emojis
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {(['off', 'few', 'some', 'many'] as AutoEmojiLevel[]).map(
                      (lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            updateCaptionStyle({
                              autoEmojiLevel: lvl,
                              autoEmojiPop: lvl !== 'off',
                            })
                          }
                          className={`py-2 rounded-full font-semibold capitalize ${
                            captionStyle.autoEmojiLevel === lvl
                              ? 'tf-gradient-bg text-white shadow-sm'
                              : 'bg-white border border-[#E2E8F0] text-[#334155]'
                          }`}
                        >
                          {lvl}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                {/* WORDS PER SCENE STEPPER + REBUILD + RESET */}
                <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]">
                  <div className="text-[11px] font-mono tracking-wider text-[#64748B] uppercase">
                    Scene Structure
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setWordsPerScene(wordsPerScene - 1)}
                        className="w-10 h-10 flex items-center justify-center text-base font-bold text-[#0F172A] hover:bg-[#E2E8F0]"
                      >
                        -
                      </button>
                      <span className="w-9 text-center font-mono font-bold text-sm tabular-nums text-[#0F172A]">
                        {wordsPerScene}
                      </span>
                      <button
                        type="button"
                        onClick={() => setWordsPerScene(wordsPerScene + 1)}
                        className="w-10 h-10 flex items-center justify-center text-base font-bold text-[#0F172A] hover:bg-[#E2E8F0]"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={rebuildScenes}
                      className="flex-1 h-10 rounded-xl bg-[#F3E8FF] border border-[#E2E8F0] text-xs font-semibold text-[#7C3AED] hover:bg-[#EDE9FE]"
                    >
                      Rebuild scenes
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={resetWordsToStyle}
                    className="w-full h-11 rounded-xl bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] flex items-center justify-center gap-2 hover:border-[#8B5CF6]/60"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#7C3AED]" />
                    <span>Reset text to style look</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 4: BG (+ Color, + Image, + Video) */}
            {!isAutoCap && activeEditorTab === 'bg' && (
              <div className="space-y-4">
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleUploadBgMedia}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#7C3AED]" />
                    <span>+ Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5 text-[#0891B2]" />
                    <span>+ Video</span>
                  </button>
                </div>

                <div className="tf-card rounded-2xl p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold text-[#0F172A]">
                    Soft Pink Bokeh Backdrop
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Soft blush pink bokeh canvas (#FFF5F8) with drifting glowing circles is active by default. You can also layer your own image or video above.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      updateCaptionStyle({canvasBgColor: '#FFF5F8'});
                      addMediaClip({
                        id: `solid_${Date.now()}`,
                        name: 'Pink Bokeh Canvas',
                        sourceUrl: 'procedural://hinglish_poetry_sample',
                        mediaKind: 'solid',
                        solidColor: '#FFF5F8',
                        sourceDuration: duration,
                        trimStart: 0,
                        trimEnd: duration,
                        timelineStart: 0,
                        playbackRate: 1,
                        volume: 1,
                        muted: false,
                        width: aspectRatio === '16:9' ? 1920 : 1080,
                        height: aspectRatio === '16:9' ? 1080 : 1920,
                      });
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs font-semibold text-[#BE0E54]"
                  >
                    Use Pink Bokeh Backdrop
                  </button>
                </div>
              </div>
            )}

            {/* TAB 5: STYLES */}
            {!isAutoCap && activeEditorTab === 'styles' && (
              <div className="space-y-3">
                <div className="text-[11px] font-mono tracking-wider text-[#64748B] uppercase">
                  Select Video Style
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {KINECUT_STYLE_PRESETS.map((preset) => {
                    const selected = captionStyle.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyStylePreset(preset.id)}
                        className={`rounded-2xl overflow-hidden border text-left transition-all ${
                          selected
                            ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30'
                            : 'border-[#E2E8F0]'
                        }`}
                      >
                        <div
                          style={{backgroundColor: preset.cardBg}}
                          className={`relative aspect-video overflow-hidden px-3 flex flex-col items-center justify-center text-center ${
                            preset.id === 'editorial_shayari'
                              ? 'bg-gradient-to-br from-[#FFF5F8] via-[#FDECF2] to-[#FCE7F3]'
                              : ''
                          }`}
                        >
                          {preset.id === 'editorial_shayari' && (
                            <>
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute -top-5 -left-5 w-16 h-16 rounded-full bg-[#F472B6]/25 blur-lg"
                              />
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute -bottom-6 -right-3 w-20 h-20 rounded-full bg-[#EC4899]/20 blur-xl"
                              />
                            </>
                          )}
                          <div
                            className={`relative z-10 flex flex-col justify-center gap-0.5 w-full ${
                              preset.id === 'stanza_staircase' ? 'items-stretch px-1' : 'items-center text-center'
                            }`}
                          >
                            {preset.previewLines.map((ln, idx) => {
                              const stairAlign =
                                preset.id !== 'stanza_staircase'
                                  ? ''
                                  : idx === 0
                                    ? 'text-left'
                                    : idx === 1
                                      ? 'text-center -translate-x-1'
                                      : idx === 2
                                        ? 'text-center translate-x-1.5'
                                        : 'text-right';
                              return (
                                <React.Fragment key={idx}>
                                  <span
                                    style={{
                                      fontFamily: `"${ln.fontFamily}", sans-serif`,
                                      color: ln.color,
                                    }}
                                    className={`leading-tight truncate max-w-full ${
                                      ln.uppercase ? 'text-base font-black uppercase' : 'text-[11px] font-medium'
                                    } ${ln.italic ? 'italic' : ''} ${stairAlign}`}
                                  >
                                    {ln.text}
                                  </span>
                                  {ln.uppercase && preset.id === 'editorial_shayari' && (
                                    <span
                                      aria-hidden="true"
                                      className="block w-14 h-[1.5px] rounded-full bg-gradient-to-r from-[#BE0E54]/15 via-[#DB2777] to-[#BE0E54]/15 my-0.5"
                                    />
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </div>
                        <div className="px-3 py-2.5 bg-[#F8FAFC] flex items-center justify-between gap-2 text-xs font-semibold text-[#0F172A]">
                          <span className="truncate">{preset.name}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 6: SFX / AUDIO */}
            {!isAutoCap && activeEditorTab === 'sfx' && (
              <div className="space-y-3 text-xs">
                <input
                  ref={sfxFileRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadSfx}
                  className="hidden"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => sfxFileRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#F5F3FF] border border-[#8B5CF6]/40 text-[#7C3AED] font-semibold"
                  >
                    + Sound (MP3 / WAV)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const beat = await createBuiltInBgmWavUrl('lofi');
                      updateAudio({
                        bgmUrl: beat.url,
                        bgmName: beat.name,
                        bgmDuration: beat.duration,
                      });
                    }}
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]"
                  >
                    + Lo-Fi Beat
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const beat = await createBuiltInBgmWavUrl('shayari');
                      updateAudio({
                        bgmUrl: beat.url,
                        bgmName: beat.name,
                        bgmDuration: beat.duration,
                      });
                    }}
                    className="px-3 py-2 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]"
                  >
                    + Shayari Pad
                  </button>
                </div>

                {audio.bgmName && (
                  <div className="p-3 rounded-xl bg-[#F1F5F9] border border-[#CBD5E1] flex items-center justify-between">
                    <span className="font-semibold text-[#7C3AED] truncate">
                      {audio.bgmName}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateAudio({bgmUrl: null, bgmName: null})}
                      className="text-rose-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl tf-card space-y-3">
                  <label className="block space-y-1">
                    <span className="flex justify-between text-[#334155]">
                      <span>Original Audio</span>
                      <span className="font-mono">
                        {Math.round(audio.originalVolume * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={audio.originalVolume}
                      onChange={(e) =>
                        updateAudio({originalVolume: Number(e.target.value)})
                      }
                      className="w-full"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="flex justify-between text-[#334155]">
                      <span>BGM / SFX Volume</span>
                      <span className="font-mono">
                        {Math.round(audio.bgmVolume * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={audio.bgmVolume}
                      onChange={(e) =>
                        updateAudio({bgmVolume: Number(e.target.value)})
                      }
                      className="w-full"
                    />
                  </label>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[#0F172A] font-medium">
                      Voice Enhancement &amp; Denoise
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={audio.voiceEnhance}
                      onClick={() =>
                        updateAudio({voiceEnhance: !audio.voiceEnhance})
                      }
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                        audio.voiceEnhance ? 'tf-gradient-bg' : 'bg-[#CBD5E1]'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white transition-transform ${
                          audio.voiceEnhance
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      const src = audio.bgmUrl || clips[0]?.sourceUrl || '';
                      if (!src) return;
                      const beats = await detectBeatMarkersFromUrl(src);
                      if (beats.length > 0) updateAudio({beatMarkers: beats});
                    }}
                    className="w-full py-2 rounded-xl bg-white border border-[#E2E8F0] text-[#7C3AED] font-semibold"
                  >
                    Auto-Detect Beat Markers ({audio.beatMarkers.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Close Confirmation Modal (Adapts cleanly between Auto Captions & Kinetic Typography) */}
      {showCloseModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-5"
          onClick={() => setShowCloseModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-2xl bg-white border border-[#E5E7EB] p-6 text-center space-y-4"
          >
            <div>
              <h3 className="font-display font-bold text-lg text-[#0F172A]">
                {isAutoCap ? "Your video isn't saved yet" : 'Close Editor?'}
              </h3>
              <p className="text-xs text-[#64748B] mt-1.5">
                {isAutoCap
                  ? 'Export your captioned video or save as a draft before leaving.'
                  : 'Your project will be saved automatically.'}
              </p>
            </div>

            {isAutoCap ? (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowCloseModal(false);
                    onOpenExport();
                  }}
                  className="w-full py-2.5 rounded-xl tf-gradient-bg text-white shadow-sm text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Export video</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await saveDraftNow();
                      setShowCloseModal(false);
                      setScreen('home');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-[#F5F3FF] border border-[#8B5CF6]/40 text-xs font-bold text-[#7C3AED]"
                  >
                    Save &amp; Leave
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCloseModal(false)}
                    className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
                  >
                    Keep Editing
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCloseModal(false)}
                  className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await saveDraftNow();
                    setShowCloseModal(false);
                    setScreen('home');
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[#F5F3FF] border border-[#8B5CF6]/40 text-xs font-bold text-[#7C3AED]"
                >
                  Save &amp; Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

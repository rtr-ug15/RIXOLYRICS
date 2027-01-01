import {create} from 'zustand';
import {ensureGoogleFontLoaded} from '../data/googleFonts';
import {
  DEFAULT_CAPTION_STYLE,
  KINECUT_STYLE_PRESETS,
} from '../data/kinecutPresets';
import {SAMPLE_TEMPLATES} from '../data/sampleProjects';
import {
  deleteProjectDraft,
  listProjectDrafts,
  loadMediaBlob,
  loadProjectDraft,
  PersistedDraft,
  saveProjectDraft,
} from '../services/indexedDb';
import {createSimpleSegmentFromText} from '../services/transcription';
import {
  getSegmentTimingMs,
  getWordTimingMs,
  isPoeticStopWord,
  msToSec,
  normalizeCaptionTimings,
  pickEmotionalKeywordIndex,
} from '../utils/syncTiming';
import {
  AspectRatio,
  AudioSettings,
  AutoCaptionTabId,
  CaptionSegment,
  CaptionStyleConfig,
  CaptionWord,
  DraftSummary,
  EditorTabId,
  KineCutFlowMode,
  KineCutScreen,
  SafeZoneMode,
  ScriptMode,
  StickerLayer,
  TimelineEffect,
  VideoClip,
} from '../types/editor';

interface EditorSnapshot {
  projectTitle: string;
  aspectRatio: AspectRatio;
  scriptMode: ScriptMode;
  clips: VideoClip[];
  captions: CaptionSegment[];
  captionStyle: CaptionStyleConfig;
  effects: TimelineEffect[];
  stickers: StickerLayer[];
  audio: AudioSettings;
  wordsPerScene: number;
}

interface EditorState extends EditorSnapshot {
  projectId: string;
  screen: KineCutScreen;
  flowMode: KineCutFlowMode;
  selectedLanguage: string;
  pickedMediaName: string | null;
  pickedMediaUrl: string | null;
  pickedMediaKind: 'video' | 'audio' | 'sample' | null;
  pickedSampleId: string;
  activeEditorTab: EditorTabId;
  activeAutoCaptionTab: AutoCaptionTabId;
  timelineZoom: 'fit' | 1 | 2 | 4 | 6;
  detectedSpeechStartSec: number | null;
  safeZoneMode: SafeZoneMode;
  currentTime: number;
  isPlaying: boolean;
  selectedClipId: string | null;
  selectedCaptionId: string | null;
  selectedEffectId: string | null;
  selectedStickerId: string | null;
  draftSavedAt: number | null;
  draftsList: DraftSummary[];
  past: EditorSnapshot[];
  future: EditorSnapshot[];

  setScreen: (screen: KineCutScreen) => void;
  startToolFlow: (mode: KineCutFlowMode) => void;
  setSelectedLanguage: (lang: string) => void;
  setPickedMedia: (params: {
    name: string;
    url: string;
    kind: 'video' | 'audio' | 'sample';
    sampleId?: string;
    duration?: number;
    width?: number;
    height?: number;
    beatMarkers?: number[];
    waveformPeaks?: number[];
    speechStartSec?: number | null;
  }) => void;
  clearPickedMedia: () => void;

  setActiveEditorTab: (tab: EditorTabId) => void;
  setActiveAutoCaptionTab: (tab: AutoCaptionTabId) => void;
  setTimelineZoom: (zoom: 'fit' | 1 | 2 | 4 | 6) => void;
  setDetectedSpeechStartSec: (sec: number | null) => void;
  snapSyncToSpeechOnset: () => void;
  setSafeZoneMode: (mode: SafeZoneMode) => void;
  setCurrentTime: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  selectItem: (
    kind: 'clip' | 'caption' | 'effect' | 'sticker' | null,
    id: string | null,
  ) => void;

  setProjectTitle: (title: string) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setScriptMode: (mode: ScriptMode) => void;
  setWordsPerScene: (count: number) => void;
  rebuildScenes: () => void;
  resetWordsToStyle: () => void;
  autoEmphasizeCaptions: () => void;

  addMediaClip: (clip: VideoClip) => void;
  updateClip: (id: string, patch: Partial<VideoClip>) => void;
  deleteClip: (id: string) => void;

  setCaptions: (captions: CaptionSegment[]) => void;
  addCaptionAtPlayhead: (text?: string) => void;
  fillFullAudioScenes: () => void;
  addWordToScene: (sceneId: string) => void;
  reorderWordInScene: (sceneId: string, fromIdx: number, toIdx: number) => void;
  updateCaption: (id: string, patch: Partial<CaptionSegment>) => void;
  updateSceneLyricsLine: (
    captionId: string,
    text: string,
    scriptMode: ScriptMode,
  ) => void;
  updateCaptionWord: (
    captionId: string,
    wordId: string,
    patch: Partial<CaptionWord>,
  ) => void;
  deleteWordFromScene: (captionId: string, wordId: string) => void;
  deleteCaption: (id: string) => void;

  updateCaptionStyle: (patch: Partial<CaptionStyleConfig>) => void;
  applyStylePreset: (presetId: string) => void;

  addEffect: (effect: TimelineEffect) => void;
  updateEffect: (id: string, patch: Partial<TimelineEffect>) => void;
  deleteEffect: (id: string) => void;

  addSticker: (sticker: StickerLayer) => void;
  updateSticker: (id: string, patch: Partial<StickerLayer>) => void;
  deleteSticker: (id: string) => void;

  updateAudio: (patch: Partial<AudioSettings>) => void;

  loadSampleTemplate: (templateId: string) => void;
  restoreLatestDraftList: () => Promise<void>;
  loadDraftById: (id: string) => Promise<void>;
  deleteDraftById: (id: string) => Promise<void>;
  saveDraftNow: () => Promise<void>;

  undo: () => void;
  redo: () => void;
  getDuration: () => number;
}

const DEFAULT_AUDIO: AudioSettings = {
  bgmUrl: null,
  bgmName: null,
  bgmDuration: 0,
  bgmVolume: 0.5,
  originalVolume: 1.0,
  fadeInSec: 0.4,
  fadeOutSec: 0.8,
  voiceEnhance: true,
  beatMarkers: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5],
  snapToBeat: true,
};

function buildSnapshotFromTemplate(templateId: string): EditorSnapshot {
  const tpl =
    SAMPLE_TEMPLATES.find((s) => s.id === templateId) || SAMPLE_TEMPLATES[0];
  const preset =
    KINECUT_STYLE_PRESETS.find((p) => p.id === tpl.presetId) ||
    KINECUT_STYLE_PRESETS[0];

  ensureGoogleFontLoaded(preset.config.fontFamily || DEFAULT_CAPTION_STYLE.fontFamily);

  return {
    projectTitle: tpl.title,
    aspectRatio: tpl.aspectRatio,
    scriptMode: 'hinglish',
    clips: [
      {
        id: `clip_${tpl.id}`,
        name: tpl.title,
        sourceUrl: `procedural://${tpl.id}`,
        mediaKind: 'solid',
        solidColor: preset.config.canvasBgColor || '#FFF5F8',
        sourceDuration: tpl.duration,
        trimStart: 0,
        trimEnd: tpl.duration,
        timelineStart: 0,
        playbackRate: 1,
        volume: 1,
        muted: false,
        width: tpl.aspectRatio === '16:9' ? 1280 : 1080,
        height: tpl.aspectRatio === '16:9' ? 720 : 1920,
      },
    ],
    captions: normalizeCaptionTimings(structuredClone(tpl.captions)),
    captionStyle: {
      ...DEFAULT_CAPTION_STYLE,
      ...preset.config,
      presetId: preset.id,
      presetName: preset.name,
      positionX: 0.5,
      positionY: 0.5,
    },
    effects: structuredClone(tpl.effects),
    stickers: [],
    audio: {
      ...DEFAULT_AUDIO,
      beatMarkers: [...tpl.beatMarkers],
    },
    wordsPerScene: 6,
  };
}

function takeSnapshot(state: EditorState): EditorSnapshot {
  return {
    projectTitle: state.projectTitle,
    aspectRatio: state.aspectRatio,
    scriptMode: state.scriptMode,
    clips: structuredClone(state.clips),
    captions: structuredClone(state.captions),
    captionStyle: structuredClone(state.captionStyle),
    effects: structuredClone(state.effects),
    stickers: structuredClone(state.stickers),
    audio: structuredClone(state.audio),
    wordsPerScene: state.wordsPerScene,
  };
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutoSave(state: EditorState) {
  if (typeof window === 'undefined' || state.screen !== 'editor') return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await state.saveDraftNow();
  }, 700);
}

const initialSnap = buildSnapshotFromTemplate('hinglish_poetry_sample');

export const useEditorStore = create<EditorState>((set, get) => {
  const commit = (
    updater: (state: EditorState) => Partial<EditorState>,
    recordHistory = true,
  ) => {
    set((state) => {
      const patch = updater(state);
      const nextPast = recordHistory
        ? [...state.past.slice(-39), takeSnapshot(state)]
        : state.past;
      const nextState = {
        ...state,
        ...patch,
        past: nextPast,
        future: recordHistory ? [] : state.future,
      };
      scheduleAutoSave(nextState);
      return nextState;
    });
  };

  return {
    projectId: `vf_${Date.now()}`,
    screen: 'home',
    flowMode: 'kinetic_typography',
    selectedLanguage: 'Hinglish (Hindi -> Roman)',
    pickedMediaName: null,
    pickedMediaUrl: null,
    pickedMediaKind: null,
    pickedSampleId: 'hinglish_poetry_sample',
    activeEditorTab: 'scenes',
    activeAutoCaptionTab: 'styles',
    timelineZoom: 4,
    detectedSpeechStartSec: null,
    safeZoneMode: 'none',
    currentTime: 0.35,
    isPlaying: false,
    selectedClipId: initialSnap.clips[0]?.id ?? null,
    selectedCaptionId: initialSnap.captions[0]?.id ?? null,
    selectedEffectId: null,
    selectedStickerId: null,
    draftSavedAt: null,
    draftsList: [],
    past: [],
    future: [],
    ...initialSnap,

    setScreen: (screen) => set({screen, isPlaying: false}),

    startToolFlow: (flowMode) =>
      set({
        flowMode,
        screen: 'pick_media',
        pickedMediaName: null,
        pickedMediaUrl: null,
        pickedMediaKind: null,
        aspectRatio: '16:9',
        captionStyle: {
          ...DEFAULT_CAPTION_STYLE,
          positionX: 0.5,
          positionY: 0.5,
        },
      }),

    setSelectedLanguage: (selectedLanguage) =>
      set({
        selectedLanguage,
        scriptMode: selectedLanguage.toLowerCase().includes('devanagari')
          ? 'devanagari'
          : 'hinglish',
      }),

    setPickedMedia: ({
      name,
      url,
      kind,
      sampleId,
      duration = 10,
      width = 1080,
      height = 1920,
      beatMarkers,
      waveformPeaks,
      speechStartSec,
    }) =>
      set((s) => {
        if (kind === 'sample' && sampleId) {
          const snap = buildSnapshotFromTemplate(sampleId);
          return {
            ...snap,
            pickedMediaName: name,
            pickedMediaUrl: url,
            pickedMediaKind: kind,
            pickedSampleId: sampleId,
            detectedSpeechStartSec: null,
            aspectRatio: snap.aspectRatio,
          };
        }

        const isVideo = kind === 'video';
        const clip: VideoClip = {
          id: `clip_${Date.now()}`,
          name,
          sourceUrl: isVideo ? url : '',
          mediaKind: isVideo ? 'video' : 'solid',
          solidColor: s.captionStyle.canvasBgColor,
          sourceDuration: duration,
          trimStart: 0,
          trimEnd: duration,
          timelineStart: 0,
          playbackRate: 1,
          volume: 1,
          muted: false,
          width: isVideo ? width : 1920,
          height: isVideo ? height : 1080,
        };

        return {
          projectTitle: name.replace(/\.[^.]+$/, ''),
          pickedMediaName: name,
          pickedMediaUrl: url,
          pickedMediaKind: kind,
          pickedSampleId: '',
          detectedSpeechStartSec: speechStartSec ?? null,
          captionStyle: {
            ...DEFAULT_CAPTION_STYLE,
            audioSyncOffset: s.captionStyle.audioSyncOffset ?? 0,
            autoEmojiPop: s.captionStyle.autoEmojiPop,
            autoEmojiLevel: s.captionStyle.autoEmojiLevel,
            positionX: 0.5,
            positionY: 0.5,
          },
          clips: [clip],
          selectedClipId: clip.id,
          // Never leave hardcoded demo lyrics ("Uski har ek yaad...") attached to real uploaded media
          captions: [],
          selectedCaptionId: null,
          currentTime: 0,
          audio: isVideo
            ? {
                ...s.audio,
                beatMarkers: beatMarkers && beatMarkers.length > 0 ? beatMarkers : [],
                waveformPeaks: waveformPeaks ?? undefined,
              }
            : {
                ...s.audio,
                bgmUrl: url,
                bgmName: name,
                bgmDuration: duration,
                bgmVolume: 1.0,
                beatMarkers: beatMarkers && beatMarkers.length > 0 ? beatMarkers : [],
                waveformPeaks: waveformPeaks ?? undefined,
              },
        };
      }),

    clearPickedMedia: () =>
      set({
        pickedMediaName: null,
        pickedMediaUrl: null,
        pickedMediaKind: null,
      }),

    setActiveEditorTab: (activeEditorTab) => set({activeEditorTab}),
    setActiveAutoCaptionTab: (activeAutoCaptionTab) => set({activeAutoCaptionTab}),
    setTimelineZoom: (timelineZoom) => set({timelineZoom}),
    setDetectedSpeechStartSec: (detectedSpeechStartSec) => set({detectedSpeechStartSec}),
    snapSyncToSpeechOnset: () =>
      commit((s) => {
        const firstWordStart = s.captions[0]?.words[0]?.start ?? s.captions[0]?.start ?? 0;
        const speechStart = s.detectedSpeechStartSec ?? 0;
        const nextOffset = Number(
          Math.max(-2, Math.min(2, speechStart - firstWordStart)).toFixed(2),
        );
        return {
          captionStyle: {...s.captionStyle, audioSyncOffset: nextOffset},
        };
      }),
    setSafeZoneMode: (safeZoneMode) => set({safeZoneMode}),

    setCurrentTime: (time) => {
      const dur = Math.max(1, get().getDuration());
      set({currentTime: Math.max(0, Math.min(dur, time))});
    },

    setIsPlaying: (isPlaying) => set({isPlaying}),

    selectItem: (kind, id) =>
      set({
        selectedClipId: kind === 'clip' ? id : null,
        selectedCaptionId: kind === 'caption' ? id : null,
        selectedEffectId: kind === 'effect' ? id : null,
        selectedStickerId: kind === 'sticker' ? id : null,
      }),

    setProjectTitle: (projectTitle) => commit(() => ({projectTitle})),
    setAspectRatio: (aspectRatio) => commit(() => ({aspectRatio})),
    setScriptMode: (scriptMode) => commit(() => ({scriptMode})),
    setWordsPerScene: (wordsPerScene) =>
      commit(() => ({wordsPerScene: Math.max(1, Math.min(12, wordsPerScene))})),

    rebuildScenes: () =>
      commit((s) => {
        const allWords = s.captions.flatMap((c) => c.words);
        if (allWords.length === 0) return {};
        const chunk = Math.max(1, s.wordsPerScene);
        const rebuilt: CaptionSegment[] = [];
        for (let i = 0; i < allWords.length; i += chunk) {
          const rawSlice = allWords.slice(i, i + chunk);
          const keyIdx = pickEmotionalKeywordIndex(
            rawSlice.map((w) => w.hinglishWord || w.devanagariWord),
          );
          const slice = rawSlice.map((w, idx) => ({
            ...w,
            isKeyword: idx === keyIdx,
            sizeMultiplier: idx === keyIdx ? 3.8 : 2.0,
          }));
          const first = getWordTimingMs(slice[0]);
          const last = getWordTimingMs(slice[slice.length - 1]);
          rebuilt.push({
            id: `scene_${Date.now()}_${i}`,
            startTimeMs: first.startTimeMs,
            endTimeMs: last.endTimeMs,
            start: msToSec(first.startTimeMs),
            end: msToSec(last.endTimeMs),
            hinglishText: slice.map((w) => w.hinglishWord).join(' '),
            devanagariText: slice.map((w) => w.devanagariWord).join(' '),
            suggestedEmoji: slice.find((w) => w.emoji)?.emoji || '',
            words: slice,
          });
        }
        return {
          captions: rebuilt,
          selectedCaptionId: rebuilt[0]?.id ?? null,
        };
      }),

    resetWordsToStyle: () =>
      commit((s) => ({
        captions: s.captions.map((c) => ({
          ...c,
          words: c.words.map((w) => ({
            ...w,
            wordColor: undefined,
            sizeMultiplier: w.isKeyword ? 3.8 : 2.0,
          })),
        })),
      })),

    autoEmphasizeCaptions: () =>
      commit((s) => ({
        captions: s.captions.map((c) => {
          const bestIdx = pickEmotionalKeywordIndex(
            c.words.map((w) => w.hinglishWord || w.devanagariWord),
          );
          return {
            ...c,
            words: c.words.map((w, idx) => ({
              ...w,
              isKeyword: idx === bestIdx,
              sizeMultiplier: idx === bestIdx ? 3.8 : 2.0,
            })),
          };
        }),
      })),

    addMediaClip: (clip) =>
      commit((s) => ({
        clips: [clip],
        selectedClipId: clip.id,
        currentTime: 0,
      })),

    updateClip: (id, patch) =>
      commit((s) => ({
        clips: s.clips.map((c) => (c.id === id ? {...c, ...patch} : c)),
      })),

    deleteClip: (id) =>
      commit((s) => ({
        clips: s.clips.filter((c) => c.id !== id),
        selectedClipId: s.selectedClipId === id ? null : s.selectedClipId,
      })),

    setCaptions: (captions) =>
      commit(() => {
        const normalized = normalizeCaptionTimings(captions);
        return {
          captions: normalized,
          selectedCaptionId: normalized[0]?.id ?? null,
        };
      }),

    addCaptionAtPlayhead: (text) =>
      commit((s) => {
        const totalDur = Math.max(2.4, s.getDuration());
        const lastEnd =
          s.captions.length > 0 ? s.captions[s.captions.length - 1].end : 0;
        const start = Number(
          Math.max(0, Math.min(totalDur - 0.8, lastEnd > 0 ? lastEnd : s.currentTime)).toFixed(2),
        );
        const end = Number(
          Math.min(totalDur, Math.max(start + 1.2, start + 3.0)).toFixed(2),
        );
        const sceneNum = s.captions.length + 1;
        const seg = createSimpleSegmentFromText(
          text || `Scene ${sceneNum} line`,
          start,
          end,
          text || `सीन ${sceneNum} लाइन`,
        );
        return {
          captions: [...s.captions, seg],
          selectedCaptionId: seg.id,
        };
      }),

    fillFullAudioScenes: () =>
      commit((s) => {
        const totalDur = Math.max(2.5, s.getDuration());
        const existing = s.captions;
        const cursorStart =
          existing.length > 0 ? existing[existing.length - 1].end : 0;
        if (cursorStart >= totalDur - 0.4) {
          return {};
        }

        const remaining = totalDur - cursorStart;
        const targetChunkSec = 3.2;
        const count = Math.max(1, Math.ceil(remaining / targetChunkSec));
        const sliceDur = remaining / count;
        const added: CaptionSegment[] = [];

        for (let i = 0; i < count; i++) {
          const sSec = Number((cursorStart + i * sliceDur).toFixed(2));
          const eSec = Number(
            (i === count - 1 ? totalDur : cursorStart + (i + 1) * sliceDur).toFixed(2),
          );
          const idx = existing.length + i + 1;
          added.push(
            createSimpleSegmentFromText(
              `Scene ${idx} text here`,
              sSec,
              eSec,
              `सीन ${idx} टेक्स्ट यहाँ`,
            ),
          );
        }

        const next = [...existing, ...added];
        return {
          captions: next,
          selectedCaptionId: added[0]?.id ?? s.selectedCaptionId,
        };
      }),

    addWordToScene: (sceneId) =>
      commit((s) => ({
        captions: s.captions.map((c) => {
          if (c.id !== sceneId) return c;
          const lastWord = c.words[c.words.length - 1];
          const segTimes = getSegmentTimingMs(c);
          const startTimeMs = lastWord
            ? getWordTimingMs(lastWord).endTimeMs
            : segTimes.startTimeMs;
          const endTimeMs = startTimeMs + 500;
          const newWord: CaptionWord = {
            id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            hinglishWord: 'word',
            devanagariWord: 'शब्द',
            startTimeMs,
            endTimeMs,
            start: msToSec(startTimeMs),
            end: msToSec(endTimeMs),
            isKeyword: false,
            sizeMultiplier: 2.0,
            emoji: '',
          };
          const words = [...c.words, newWord];
          const nextSegEndMs = Math.max(segTimes.endTimeMs, endTimeMs);
          return {
            ...c,
            endTimeMs: nextSegEndMs,
            end: msToSec(nextSegEndMs),
            words,
            hinglishText: words.map((w) => w.hinglishWord).join(' '),
            devanagariText: words.map((w) => w.devanagariWord).join(' '),
          };
        }),
      })),

    reorderWordInScene: (sceneId, fromIdx, toIdx) =>
      commit((s) => ({
        captions: s.captions.map((c) => {
          if (c.id !== sceneId) return c;
          if (toIdx < 0 || toIdx >= c.words.length || fromIdx === toIdx) return c;
          const next = [...c.words];
          const [moved] = next.splice(fromIdx, 1);
          next.splice(toIdx, 0, moved);
          const segTimes = getSegmentTimingMs(c);
          const spanMs = Math.max(400, segTimes.endTimeMs - segTimes.startTimeMs);
          const perMs = spanMs / Math.max(1, next.length);
          const retimed = next.map((w, idx) => {
            const sMs = Math.round(segTimes.startTimeMs + idx * perMs);
            const eMs = Math.max(sMs + 40, Math.round(segTimes.startTimeMs + (idx + 1) * perMs));
            return {
              ...w,
              startTimeMs: sMs,
              endTimeMs: eMs,
              start: msToSec(sMs),
              end: msToSec(eMs),
            };
          });
          return {
            ...c,
            words: retimed,
            hinglishText: retimed.map((w) => w.hinglishWord).join(' '),
            devanagariText: retimed.map((w) => w.devanagariWord).join(' '),
          };
        }),
      })),

    updateCaption: (id, patch) =>
      commit((s) => ({
        captions: s.captions.map((c) => (c.id === id ? {...c, ...patch} : c)),
      })),

    updateSceneLyricsLine: (captionId, text, scriptMode) =>
      commit((s) => ({
        captions: s.captions.map((c) => {
          if (c.id !== captionId) return c;
          const tokens = text
            .trim()
            .split(/\s+/)
            .filter(Boolean);
          if (tokens.length === 0) return c;

          const segTimes = getSegmentTimingMs(c);
          const spanMs = Math.max(200, segTimes.endTimeMs - segTimes.startTimeMs);
          const prevWords = c.words || [];
          const sameCount = prevWords.length === tokens.length;

          const nextWords: CaptionWord[] = tokens.map((tok, idx) => {
            if (sameCount && prevWords[idx]) {
              const oldW = prevWords[idx];
              return {
                ...oldW,
                hinglishWord: scriptMode === 'hinglish' ? tok : oldW.hinglishWord,
                devanagariWord:
                  scriptMode === 'devanagari'
                    ? tok
                    : oldW.devanagariWord === oldW.hinglishWord
                      ? tok
                      : oldW.devanagariWord,
              };
            }
            const perMs = spanMs / tokens.length;
            const wsMs = Math.round(segTimes.startTimeMs + idx * perMs);
            const weMs = Math.max(
              wsMs + 40,
              Math.round(segTimes.startTimeMs + (idx + 1) * perMs),
            );
            const oldAtIdx = prevWords[idx];
            return {
              id: oldAtIdx?.id || `w_edit_${Date.now()}_${idx}`,
              hinglishWord: tok,
              devanagariWord: tok,
              startTimeMs: wsMs,
              endTimeMs: weMs,
              start: msToSec(wsMs),
              end: msToSec(weMs),
              isKeyword: Boolean(oldAtIdx?.isKeyword),
              sizeMultiplier: oldAtIdx?.sizeMultiplier ?? 2.0,
              wordColor: oldAtIdx?.wordColor,
              emoji: oldAtIdx?.emoji || '',
            };
          });

          const validKeys = nextWords
            .map((w, idx) => (w.isKeyword && !isPoeticStopWord(w.hinglishWord) ? idx : -1))
            .filter((idx) => idx >= 0);
          const chosenIdx =
            validKeys.length === 1
              ? validKeys[0]
              : pickEmotionalKeywordIndex(nextWords.map((w) => w.hinglishWord));
          const finalWords = nextWords.map((w, idx) => ({
            ...w,
            isKeyword: idx === chosenIdx,
            sizeMultiplier: idx === chosenIdx ? 3.4 : 2.0,
          }));

          return {
            ...c,
            hinglishText: finalWords.map((w) => w.hinglishWord).join(' '),
            devanagariText: finalWords.map((w) => w.devanagariWord).join(' '),
            words: finalWords,
          };
        }),
      })),

    updateCaptionWord: (captionId, wordId, patch) =>
      commit((s) => ({
        captions: s.captions.map((c) => {
          if (c.id !== captionId) return c;
          const words = c.words.map((w) => {
            if (w.id !== wordId) return w;
            const merged = {...w, ...patch};
            if (typeof patch.startTimeMs === 'number' && typeof patch.start !== 'number') {
              merged.start = msToSec(patch.startTimeMs);
            } else if (typeof patch.start === 'number' && typeof patch.startTimeMs !== 'number') {
              merged.startTimeMs = Math.round(patch.start * 1000);
            }
            if (typeof patch.endTimeMs === 'number' && typeof patch.end !== 'number') {
              merged.end = msToSec(patch.endTimeMs);
            } else if (typeof patch.end === 'number' && typeof patch.endTimeMs !== 'number') {
              merged.endTimeMs = Math.round(patch.end * 1000);
            }
            return merged;
          });
          const firstMs = words[0] ? getWordTimingMs(words[0]).startTimeMs : getSegmentTimingMs(c).startTimeMs;
          const lastMs = words[words.length - 1]
            ? getWordTimingMs(words[words.length - 1]).endTimeMs
            : getSegmentTimingMs(c).endTimeMs;
          return {
            ...c,
            startTimeMs: firstMs,
            endTimeMs: lastMs,
            start: msToSec(firstMs),
            end: msToSec(lastMs),
            words,
            hinglishText: words.map((w) => w.hinglishWord).join(' '),
            devanagariText: words.map((w) => w.devanagariWord).join(' '),
          };
        }),
      })),

    deleteWordFromScene: (captionId, wordId) =>
      commit((s) => ({
        captions: s.captions.map((c) => {
          if (c.id !== captionId) return c;
          const words = c.words.filter((w) => w.id !== wordId);
          return {
            ...c,
            words,
            hinglishText: words.map((w) => w.hinglishWord).join(' '),
            devanagariText: words.map((w) => w.devanagariWord).join(' '),
          };
        }),
      })),

    deleteCaption: (id) =>
      commit((s) => ({
        captions: s.captions.filter((c) => c.id !== id),
        selectedCaptionId: s.selectedCaptionId === id ? null : s.selectedCaptionId,
      })),

    updateCaptionStyle: (patch) => {
      if (patch.fontFamily) ensureGoogleFontLoaded(patch.fontFamily);
      commit((s) => ({
        captionStyle: {
          ...s.captionStyle,
          ...patch,
        },
      }));
    },

    applyStylePreset: (presetId) => {
      const preset =
        KINECUT_STYLE_PRESETS.find((p) => p.id === presetId) ||
        KINECUT_STYLE_PRESETS[0];
      if (!preset) return;
      if (preset.config.fontFamily) {
        ensureGoogleFontLoaded(preset.config.fontFamily);
      }
      commit((s) => ({
        captionStyle: {
          ...s.captionStyle,
          ...preset.config,
          presetId: preset.id,
          presetName: preset.name,
        },
        clips: s.clips.map((c) =>
          c.mediaKind === 'solid' || c.sourceUrl.startsWith('procedural://')
            ? {...c, solidColor: preset.config.canvasBgColor || c.solidColor}
            : c,
        ),
      }));
    },

    addEffect: (effect) =>
      commit((s) => ({
        effects: [...s.effects, effect],
        selectedEffectId: effect.id,
      })),

    updateEffect: (id, patch) =>
      commit((s) => ({
        effects: s.effects.map((e) => (e.id === id ? {...e, ...patch} : e)),
      })),

    deleteEffect: (id) =>
      commit((s) => ({
        effects: s.effects.filter((e) => e.id !== id),
        selectedEffectId: s.selectedEffectId === id ? null : s.selectedEffectId,
      })),

    addSticker: (sticker) => {
      if (sticker.fontFamily) ensureGoogleFontLoaded(sticker.fontFamily);
      commit((s) => ({
        stickers: [...s.stickers, sticker],
        selectedStickerId: sticker.id,
      }));
    },

    updateSticker: (id, patch) =>
      commit((s) => ({
        stickers: s.stickers.map((st) => (st.id === id ? {...st, ...patch} : st)),
      })),

    deleteSticker: (id) =>
      commit((s) => ({
        stickers: s.stickers.filter((st) => st.id !== id),
        selectedStickerId: s.selectedStickerId === id ? null : s.selectedStickerId,
      })),

    updateAudio: (patch) =>
      commit((s) => ({
        audio: {...s.audio, ...patch},
      })),

    loadSampleTemplate: (templateId) => {
      const snap = buildSnapshotFromTemplate(templateId);
      set({
        ...snap,
        currentTime: 0.35,
        isPlaying: false,
        selectedClipId: snap.clips[0]?.id ?? null,
        selectedCaptionId: snap.captions[0]?.id ?? null,
      });
    },

    restoreLatestDraftList: async () => {
      try {
        const list = await listProjectDrafts();
        set({draftsList: list});
      } catch {
        // ignore
      }
    },

    loadDraftById: async (id) => {
      const draft = await loadProjectDraft(id);
      if (!draft) return;

      const hydratedClips = await Promise.all(
        draft.clips.map(async (c) => {
          if (c.sourceUrl.startsWith('procedural://')) return c;
          const blob = await loadMediaBlob(`clip_${c.id}`);
          if (blob) return {...c, sourceUrl: URL.createObjectURL(blob)};
          return c;
        }),
      );

      let bgmUrl = draft.audio.bgmUrl;
      if (bgmUrl && !bgmUrl.startsWith('procedural://')) {
        const bgmBlob = await loadMediaBlob(`bgm_${draft.id}`);
        if (bgmBlob) bgmUrl = URL.createObjectURL(bgmBlob);
      }

      ensureGoogleFontLoaded(draft.captionStyle.fontFamily);
      set({
        projectId: draft.id,
        projectTitle: draft.title,
        aspectRatio: draft.aspectRatio,
        scriptMode: draft.scriptMode,
        clips: hydratedClips,
        captions: normalizeCaptionTimings(draft.captions),
        captionStyle: {
          ...DEFAULT_CAPTION_STYLE,
          audioSyncOffset: draft.captionStyle.audioSyncOffset ?? 0,
          autoEmojiPop: draft.captionStyle.autoEmojiPop,
          autoEmojiLevel: draft.captionStyle.autoEmojiLevel,
          positionX: 0.5,
          positionY: 0.5,
        },
        effects: draft.effects,
        stickers: draft.stickers,
        audio: {...draft.audio, bgmUrl},
        draftSavedAt: draft.updatedAt,
        currentTime: 0,
        isPlaying: false,
        screen: 'editor',
        past: [],
        future: [],
      });
    },

    deleteDraftById: async (id) => {
      try {
        await deleteProjectDraft(id);
        const list = await listProjectDrafts();
        set({draftsList: list});
      } catch {
        // ignore
      }
    },

    saveDraftNow: async () => {
      const state = get();
      try {
        const draft: PersistedDraft = {
          id: state.projectId,
          title: state.projectTitle,
          updatedAt: Date.now(),
          aspectRatio: state.aspectRatio,
          scriptMode: state.scriptMode,
          clips: state.clips,
          captions: state.captions,
          captionStyle: state.captionStyle,
          effects: state.effects,
          stickers: state.stickers,
          audio: state.audio,
        };
        await saveProjectDraft(draft);
        const list = await listProjectDrafts();
        set({draftSavedAt: draft.updatedAt, draftsList: list});
      } catch {
        // ignore
      }
    },

    undo: () =>
      set((s) => {
        if (s.past.length === 0) return s;
        const previous = s.past[s.past.length - 1];
        const nextPast = s.past.slice(0, -1);
        const currentSnap = takeSnapshot(s);
        return {
          ...s,
          ...previous,
          past: nextPast,
          future: [currentSnap, ...s.future.slice(0, 39)],
        };
      }),

    redo: () =>
      set((s) => {
        if (s.future.length === 0) return s;
        const next = s.future[0];
        const nextFuture = s.future.slice(1);
        const currentSnap = takeSnapshot(s);
        return {
          ...s,
          ...next,
          past: [...s.past.slice(-39), currentSnap],
          future: nextFuture,
        };
      }),

    getDuration: () => {
      const s = get();
      const clipEnd = s.clips.reduce(
        (max, c) =>
          Math.max(
            max,
            c.timelineStart + (c.trimEnd - c.trimStart) / Math.max(0.25, c.playbackRate),
          ),
        0,
      );
      const capEnd = s.captions.reduce((max, c) => Math.max(max, c.end), 0);
      const fxEnd = s.effects.reduce((max, e) => Math.max(max, e.end), 0);
      return Math.max(5, clipEnd, capEnd, fxEnd);
    },
  };
});

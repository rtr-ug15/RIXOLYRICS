import {openDB, IDBPDatabase} from 'idb';
import {
  AspectRatio,
  AudioSettings,
  CaptionSegment,
  CaptionStyleConfig,
  DraftSummary,
  ScriptMode,
  StickerLayer,
  TimelineEffect,
  VideoClip,
} from '../types/editor';

export interface PersistedDraft {
  id: string;
  title: string;
  updatedAt: number;
  aspectRatio: AspectRatio;
  scriptMode: ScriptMode;
  clips: VideoClip[];
  captions: CaptionSegment[];
  captionStyle: CaptionStyleConfig;
  effects: TimelineEffect[];
  stickers: StickerLayer[];
  audio: AudioSettings;
}

const DB_NAME = 'kinescript-studio-db';
const DB_VERSION = 1;
const DRAFTS_STORE = 'drafts';
const MEDIA_STORE = 'mediaBlobs';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(DRAFTS_STORE)) {
          db.createObjectStore(DRAFTS_STORE, {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          db.createObjectStore(MEDIA_STORE);
        }
      },
    });
  }
  return dbPromise;
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put(MEDIA_STORE, blob, key);
}

export async function loadMediaBlob(key: string): Promise<Blob | undefined> {
  const db = await getDb();
  return db.get(MEDIA_STORE, key);
}

export async function saveProjectDraft(draft: PersistedDraft): Promise<void> {
  const db = await getDb();
  await db.put(DRAFTS_STORE, draft);
  localStorage.setItem('kinescript_active_draft_id', draft.id);
}

export async function loadProjectDraft(
  id: string,
): Promise<PersistedDraft | undefined> {
  const db = await getDb();
  return db.get(DRAFTS_STORE, id);
}

export async function listProjectDrafts(): Promise<DraftSummary[]> {
  const db = await getDb();
  const all = (await db.getAll(DRAFTS_STORE)) as PersistedDraft[];
  return all
    .map((d) => {
      const duration =
        d.clips.reduce(
          (max, c) =>
            Math.max(
              max,
              c.timelineStart + (c.trimEnd - c.trimStart) / Math.max(0.25, c.playbackRate),
            ),
          0,
        ) || 8;
      const wordCount = d.captions.reduce(
        (acc, c) => acc + Math.max(c.words?.length || 0, c.hinglishText.split(/\s+/).filter(Boolean).length),
        0,
      );
      return {
        id: d.id,
        title: d.title,
        updatedAt: d.updatedAt,
        aspectRatio: d.aspectRatio,
        duration,
        sceneCount: d.captions.length,
        wordCount,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteProjectDraft(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(DRAFTS_STORE, id);
}

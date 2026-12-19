// Cloud voice audio kept on the device so that replaying a sentence costs no Workers AI quota.
// Regenerable data: capped, evicted least-recently-used first, never tied to a lesson.

const DB_NAME = "kwankii-voice";
const STORE = "clips";
export const MAX_VOICE_BYTES = 100 * 1024 * 1024;
export const VOICE_MODEL = "aura-1";

export type Clip = { key: string; blob: Blob; size: number; lastUsed: number };

/** One clip per model, speaker, language and sentence. Extra spaces never make a second copy. */
export function clipKey(speaker: string, text: string, lang: string): string {
  return `${VOICE_MODEL}|${speaker}|${lang}|${text.replace(/\s+/g, " ").trim()}`;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("could not open voice storage"));
  });
}

function wrap<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("voice storage failed"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    return await work(db.transaction(STORE, mode).objectStore(STORE));
  } finally {
    db.close();
  }
}

export const hasVoiceStorage = () => typeof indexedDB !== "undefined";

// Remembers whether the store is empty so a device with no clips does not query it for every sentence.
let emptyKnown: boolean | null = null;
const touched = () => {
  emptyKnown = null;
};

export async function hasAnyClip(): Promise<boolean> {
  if (emptyKnown === null) emptyKnown = (await withStore("readonly", (store) => wrap(store.count()))) === 0;
  return !emptyKnown;
}

/** Speakers that have at least one stored clip. */
export async function storedSpeakers(): Promise<string[]> {
  const keys = await withStore("readonly", (store) => wrap(store.getAllKeys()));
  return [...new Set(keys.map((key) => String(key).split("|")[1]).filter(Boolean))];
}

/**
 * Finds a stored clip for the sentence: the chosen speaker first, then any other speaker.
 * A backup from another device may have used a different speaker, and any recorded voice beats none.
 */
export async function findClip(text: string, speakers: string[], lang: string): Promise<Blob | undefined> {
  if (!(await hasAnyClip())) return undefined;
  for (const speaker of speakers) {
    const blob = await getClip(clipKey(speaker, text, lang));
    if (blob) return blob;
  }
  return undefined;
}

/** Returns the clip and marks it as just used. */
export async function getClip(key: string): Promise<Blob | undefined> {
  return withStore("readwrite", async (store) => {
    const clip = await wrap<Clip | undefined>(store.get(key));
    if (!clip) return undefined;
    await wrap(store.put({ ...clip, lastUsed: Date.now() }));
    return clip.blob;
  });
}

export async function hasClip(key: string): Promise<boolean> {
  return withStore("readonly", async (store) => (await wrap(store.count(key))) > 0);
}

export async function putClip(key: string, blob: Blob, lastUsed = Date.now()): Promise<void> {
  touched();
  await withStore("readwrite", (store) => wrap(store.put({ key, blob, size: blob.size, lastUsed } satisfies Clip)));
  await evictVoice();
}

export async function listClips(): Promise<Clip[]> {
  return withStore("readonly", (store) => wrap<Clip[]>(store.getAll()));
}

/** True when every non-empty sentence has a stored clip (any speaker — playback accepts any, ADR 0010). */
export function allTextsStored(texts: string[], clips: Pick<Clip, "key">[], lang: string): boolean {
  const wanted = [...new Set(texts.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean))];
  if (!wanted.length) return false;
  const stored = new Set(clips.map((clip) => {
    const parts = clip.key.split("|");
    // Key format: model|speaker|lang|text. Older keys (model|speaker|text) no
    // longer match and are simply regenerated (the cache is regenerable).
    return parts.length >= 4 && parts[2] === lang ? parts.slice(3).join("|") : "";
  }));
  return wanted.every((text) => stored.has(text));
}

export async function voiceStats(): Promise<{ count: number; bytes: number }> {
  const clips = await listClips();
  return { count: clips.length, bytes: clips.reduce((sum, clip) => sum + clip.size, 0) };
}

export async function clearVoice(): Promise<void> {
  touched();
  await withStore("readwrite", (store) => wrap(store.clear()));
}

/** Removes the least recently used clips until the total fits the cap. Returns how many were removed. */
export async function evictVoice(max = MAX_VOICE_BYTES): Promise<number> {
  const clips = (await listClips()).sort((a, b) => a.lastUsed - b.lastUsed);
  let total = clips.reduce((sum, clip) => sum + clip.size, 0);
  const doomed: string[] = [];
  for (const clip of clips) {
    if (total <= max) break;
    doomed.push(clip.key);
    total -= clip.size;
  }
  if (doomed.length) touched();
  if (doomed.length) await withStore("readwrite", async (store) => void (await Promise.all(doomed.map((key) => wrap(store.delete(key))))));
  return doomed.length;
}

const DB_NAME = "kwankii-audio";
const STORE = "recordings";
export const MAX_TOTAL_BYTES = 200 * 1024 * 1024;

export type StoredAudio = { lessonId: string; blob: Blob; durationMs: number; createdAt: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "lessonId" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("could not open audio storage"));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("audio storage failed"));
    });
  } finally {
    db.close();
  }
}

export const hasAudioStorage = () => typeof indexedDB !== "undefined";

export const getAudio = (lessonId: string) => run<StoredAudio | undefined>("readonly", (store) => store.get(lessonId));
export const saveAudio = async (audio: StoredAudio) => void (await run("readwrite", (store) => store.put(audio)));
export const deleteAudio = async (lessonId: string) => void (await run("readwrite", (store) => store.delete(lessonId)));
export const listAudio = () => run<StoredAudio[]>("readonly", (store) => store.getAll());

export async function totalAudioBytes(): Promise<number> {
  const all = await run<StoredAudio[]>("readonly", (store) => store.getAll());
  return all.reduce((sum, item) => sum + item.blob.size, 0);
}

/** Asks the browser not to evict the audio. Failure is fine: the audio still plays until the browser clears storage. */
export async function requestPersistence() {
  try {
    await navigator.storage?.persist?.();
  } catch (error) {
    console.error("Could not request persistent storage", error);
  }
}

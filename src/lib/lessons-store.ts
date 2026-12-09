import { isLessonStore, STORAGE_KEY, type LessonStore } from "./lessons.ts";

// Lessons live in IndexedDB (ADR 0021), following the audio-store.ts pattern, so a large
// library is not capped by the ~5 MB synchronous localStorage quota. The old localStorage
// copy is migrated once: read it, write it to IndexedDB, and only then remove the legacy
// key. If the IndexedDB write fails, the legacy copy stays untouched and the caller keeps
// using it (and shows the storageFull notice), so no data is lost.

const DB_NAME = "kwankii-lessons";
const STORE = "kv";
const STORE_KEY = "store";

export type LessonStoreDeps = {
  readIdb: () => Promise<unknown>;
  writeIdb: (store: LessonStore) => Promise<void>;
  readLegacy: () => string | null;
  writeLegacy: (value: string) => void;
  removeLegacy: () => void;
};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("could not open lesson storage"));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("lesson storage failed"));
    });
  } finally {
    db.close();
  }
}

export const hasLessonStorage = () => typeof indexedDB !== "undefined";

const defaultDeps: LessonStoreDeps = {
  readIdb: () => run<unknown>("readonly", (store) => store.get(STORE_KEY)),
  writeIdb: async (store) => void (await run("readwrite", (s) => s.put(store, STORE_KEY))),
  readLegacy: () => localStorage.getItem(STORAGE_KEY),
  writeLegacy: (value) => localStorage.setItem(STORAGE_KEY, value),
  removeLegacy: () => localStorage.removeItem(STORAGE_KEY),
};

export type LoadedLessons = {
  /** The validated store, or null when nothing usable is saved yet. */
  store: LessonStore | null;
  /** A saved value existed but was not a valid LessonStore. */
  invalid: boolean;
  /** Legacy localStorage data was copied to IndexedDB and the legacy key removed. */
  migrated: boolean;
  /** Legacy data exists but could not be written to IndexedDB; it was left untouched. */
  migrationFailed: boolean;
};

export async function loadLessonStore(deps: LessonStoreDeps = defaultDeps): Promise<LoadedLessons> {
  let fromIdb: unknown;
  try {
    fromIdb = await deps.readIdb();
  } catch {
    fromIdb = undefined; // IndexedDB unavailable/blocked: fall through to the legacy copy.
  }
  if (fromIdb !== undefined) {
    return isLessonStore(fromIdb)
      ? { store: fromIdb, invalid: false, migrated: false, migrationFailed: false }
      : { store: null, invalid: true, migrated: false, migrationFailed: false };
  }
  const legacy = deps.readLegacy();
  if (legacy === null) return { store: null, invalid: false, migrated: false, migrationFailed: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(legacy);
  } catch {
    return { store: null, invalid: true, migrated: false, migrationFailed: false };
  }
  if (!isLessonStore(parsed)) return { store: null, invalid: true, migrated: false, migrationFailed: false };
  try {
    await deps.writeIdb(parsed);
  } catch {
    return { store: parsed, invalid: false, migrated: false, migrationFailed: true };
  }
  deps.removeLegacy();
  return { store: parsed, invalid: false, migrated: true, migrationFailed: false };
}

/**
 * Saves to IndexedDB. On failure (quota/blocked) falls back to the legacy localStorage key so
 * the library is still kept on this device; throws only when both writes fail.
 */
export async function saveLessonStore(store: LessonStore, deps: LessonStoreDeps = defaultDeps): Promise<void> {
  try {
    await deps.writeIdb(store);
    deps.removeLegacy();
  } catch (error) {
    try {
      deps.writeLegacy(JSON.stringify(store));
    } catch {
      throw error;
    }
  }
}

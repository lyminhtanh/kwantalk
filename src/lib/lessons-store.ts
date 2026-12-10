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
  /** Synchronous copy stashed when the tab unloads inside the debounce window (ADR 0064). */
  readPending?: () => string | null;
  clearPending?: () => void;
};

const PENDING_KEY = "kwankii.lessons.pending.v1";

/**
 * Synchronous unload stash. A tab closed/reloaded inside the 400 ms debounce window
 * cannot rely on an IndexedDB transaction started at pagehide completing, so the
 * pending store is written to localStorage synchronously (once per unload, never per
 * keystroke). On next load it wins over IndexedDB, is written back there, and cleared.
 */
export function stashPendingStore(store: LessonStore): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(store));
  } catch {
    // Quota/full: nothing synchronous left to do; the async IndexedDB flush is best effort.
  }
}

// One shared connection (ADR 0064): opening/closing the database per operation added
// overhead to every read/write. The promise is cached; it is dropped when the connection
// closes, another tab requests a version change, or opening fails, so the next operation
// reopens instead of reusing a dead handle.
let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        if (dbPromise) dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error("could not open lesson storage"));
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error("lesson storage blocked by another tab"));
    };
  });
  return dbPromise;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const request = work(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("lesson storage failed"));
  });
}

export const hasLessonStorage = () => typeof indexedDB !== "undefined";

const defaultDeps: LessonStoreDeps = {
  readIdb: () => run<unknown>("readonly", (store) => store.get(STORE_KEY)),
  writeIdb: async (store) => void (await run("readwrite", (s) => s.put(store, STORE_KEY))),
  readLegacy: () => localStorage.getItem(STORAGE_KEY),
  writeLegacy: (value) => localStorage.setItem(STORAGE_KEY, value),
  removeLegacy: () => localStorage.removeItem(STORAGE_KEY),
  readPending: () => localStorage.getItem(PENDING_KEY),
  clearPending: () => localStorage.removeItem(PENDING_KEY),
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
  // Unload stash first (ADR 0064): it is the newest store when present — it was written
  // by a tab that unloaded before its debounced IndexedDB write could land.
  const pending = deps.readPending?.() ?? null;
  if (pending !== null) {
    let pendingStore: unknown;
    try {
      pendingStore = JSON.parse(pending);
    } catch {
      pendingStore = undefined;
    }
    if (isLessonStore(pendingStore)) {
      try {
        await deps.writeIdb(pendingStore);
        deps.clearPending?.();
      } catch {
        // Keep the stash (next load retries) and still serve the newest data now.
      }
      return { store: pendingStore, invalid: false, migrated: false, migrationFailed: false };
    }
    deps.clearPending?.(); // corrupt stash: drop it and fall through to IndexedDB.
  }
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
    deps.clearPending?.();
    deps.removeLegacy();
  } catch (error) {
    try {
      deps.writeLegacy(JSON.stringify(store));
    } catch {
      throw error;
    }
  }
}

// Local-folder sync backend (ADR 0124): a File System Access directory handle
// persisted in IndexedDB. Files inside use the exact Drive revision file names
// and JSON bodies (see drive.ts revisionFileName), so a folder under Drive for
// desktop syncs across devices with no OAuth at all.

export type FolderPermissionMode = "read" | "readwrite";

export interface FolderFileHandleLike {
  kind: "file";
  name: string;
  getFile: () => Promise<{ text: () => Promise<string> }>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

export interface FolderDirHandleLike {
  kind: "directory";
  name: string;
  queryPermission?: (descriptor?: { mode?: FolderPermissionMode }) => Promise<string>;
  requestPermission?: (descriptor?: { mode?: FolderPermissionMode }) => Promise<string>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FolderFileHandleLike>;
  removeEntry: (name: string) => Promise<void>;
  values: () => AsyncIterable<{ kind: string; name: string }>;
}

export class FolderPermissionError extends Error {
  constructor() {
    super("Quyền truy cập thư mục chưa có — Chrome đã hết quyền khi đóng tab. Hãy bấm biểu tượng đám mây lỗi ở thanh trên cùng, hoặc nút ‘Cấp lại quyền thư mục’, để cấp lại.");
    this.name = "FolderPermissionError";
  }
}

export class FolderGoneError extends Error {
  constructor(name: string) {
    super(`Không tìm thấy thư mục “${name}” nữa (có thể đã đổi chỗ/xóa). Mở Cài đặt và chọn lại thư mục.`);
    this.name = "FolderGoneError";
  }
}

export const supportsDirectoryPicker = (): boolean =>
  typeof window !== "undefined" && "showDirectoryPicker" in window;

type ShowDirectoryPicker = (options?: { mode?: "read" | "readwrite" }) => Promise<FolderDirHandleLike>;

export async function ensureFolderPermission(
  handle: FolderDirHandleLike,
  mode: FolderPermissionMode = "readwrite",
  optionsArg: { interactive?: boolean } = {},
): Promise<void> {
  const options = { mode };
  const query = handle.queryPermission?.bind(handle);
  const request = handle.requestPermission?.bind(handle);
  if (query) {
    if ((await query(options).catch(() => "prompt")) === "granted") return;
  }
  // ADR 0155: only a direct user gesture may call requestPermission (Chrome shows its dialog).
  if (optionsArg.interactive && request) {
    if ((await request(options).catch(() => "denied")) === "granted") return;
  }
  if (!query && !request) return;
  throw new FolderPermissionError();
}

/** Minimal file-store over a picked directory, injectable for tests. */
export function createFolderFileStore(dir: FolderDirHandleLike, options: { interactive?: boolean } = {}) {
  return {
    dirName: dir.name,
    async listFiles(): Promise<{ name: string; text: string }[]> {
      await ensureFolderPermission(dir, "read", options);
      const files: { name: string; text: string }[] = [];
      for await (const entry of dir.values()) {
        if (entry.kind !== "file") continue;
        try {
          const handle = await dir.getFileHandle(entry.name);
          const file = await handle.getFile();
          files.push({ name: entry.name, text: await file.text() });
        } catch {
          console.error("Local-folder file skipped", entry.name);
        }
      }
      return files;
    },
    async writeFile(name: string, text: string): Promise<void> {
      await ensureFolderPermission(dir, "readwrite", options);
      const handle = await dir.getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      try {
        await writable.write(text);
      } finally {
        await writable.close();
      }
    },
    async deleteFile(name: string): Promise<void> {
      await ensureFolderPermission(dir, "readwrite", options);
      await dir.removeEntry(name);
    },
  };
}

export type FolderFileStore = ReturnType<typeof createFolderFileStore>;

// --- Handle persistence (dedicated IndexedDB, separate from sync meta) ---

const HANDLE_DB = "kwankii-local-folder";
const HANDLE_STORE = "handles";
const HANDLE_KEY = "dir";

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(HANDLE_STORE)) {
        request.result.createObjectStore(HANDLE_STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Không mở được chỗ lưu thư mục."));
  });
}

async function handleRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Không thao tác được chỗ lưu thư mục."));
  });
}

export async function saveFolderHandle(handle: FolderDirHandleLike): Promise<void> {
  const db = await openHandleDb();
  try {
    await handleRequest(db.transaction(HANDLE_STORE, "readwrite").objectStore(HANDLE_STORE).put({ key: HANDLE_KEY, handle }));
  } finally {
    db.close();
  }
}

export async function loadFolderStore(options: { interactive?: boolean } = {}): Promise<FolderFileStore | null> {
  const db = await openHandleDb();
  try {
    const row = await handleRequest(db.transaction(HANDLE_STORE, "readonly").objectStore(HANDLE_STORE).get(HANDLE_KEY)) as
      | { handle?: FolderDirHandleLike }
      | undefined;
    if (!row?.handle) return null;
    return createFolderFileStore(row.handle, options);
  } finally {
    db.close();
  }
}

export async function clearFolderHandle(): Promise<void> {
  const db = await openHandleDb();
  try {
    await handleRequest(db.transaction(HANDLE_STORE, "readwrite").objectStore(HANDLE_STORE).delete(HANDLE_KEY));
  } finally {
    db.close();
  }
}

export async function pickLocalFolder(): Promise<FolderDirHandleLike> {
  const picker = (window as unknown as { showDirectoryPicker?: ShowDirectoryPicker }).showDirectoryPicker;
  if (!picker) throw new Error("Trình duyệt này chưa hỗ trợ chọn thư mục trên máy.");
  let handle: FolderDirHandleLike;
  try {
    handle = await picker({ mode: "readwrite" });
  } catch (error) {
    // User cancelled the native picker — surface as an abort, not a failure notice.
    const abort = new Error("cancelled");
    abort.name = "AbortError";
    if ((error as { name?: string })?.name === "AbortError") throw abort;
    throw error;
  }
  await saveFolderHandle(handle);
  return handle;
}

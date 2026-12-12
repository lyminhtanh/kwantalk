import { isLessonStore, Lesson, LessonStore } from "./lessons";
import { readCloudConfig, normalizeWorkerUrl } from "./speech/cloud";
import { AppliedFingerprint, compareRevisions, fingerprint, LessonRevision, lessonContent, localDayKey, mergeLessonRevisions, previousFingerprint, progressValues, ProgressField, stableJson, storeIsDirty } from "./sync-core";
import { getDriveToken } from "./drive/auth";
import { deleteDriveFolderFiles, downloadDriveFile, ensureDriveFolders, listDriveFiles, resetDriveFoldersCache, revisionFileName, revisionKeyFromFileName, uploadDriveFile } from "./drive/drive";

const DB_NAME = "kwankii-sync";
const DB_VERSION = 1;
const META = "meta";
const REVISIONS = "revisions";
const SNAPSHOTS = "snapshots";
const PREFS_KEY = "kwankii.sync.v1";
export const SYNC_PREFS_EVENT = "kwankii:sync-preferences";
const MAX_DAILY_WRITES = 900;

/** Daily write cap reached (ADR 0090/0091). Callers map this to notice.syncQuota; the message stays internal. */
export class SyncQuotaError extends Error {
  constructor() {
    super("sync daily write quota reached");
    this.name = "SyncQuotaError";
  }
}
const PAGE_SIZE = 100;

export type SyncBackend = "cloudflare" | "google-drive" | "local-folder";
export type SyncPreferences = { backend: SyncBackend | "off"; audioEnabled: boolean; driveEmail?: string };
export type SyncSummary = { uploaded: number; downloaded: number; total: number };
type SyncMeta = { key: string; deviceId: string; initialized: boolean; lastApplied: Record<string, string | AppliedFingerprint>; writeDay: string; writesToday: number; lastSyncSuccessAt?: number };
type StoredRevision = { key: string; revision: LessonRevision };
type Snapshot = { key: string; expiresAt: number; store: LessonStore };

export const readSyncPreferences = (): SyncPreferences => {
  try {
    const value = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as (Partial<SyncPreferences> & { enabled?: unknown }) | null;
    const backend: SyncPreferences["backend"] = value?.backend === "google-drive" || value?.backend === "cloudflare" || value?.backend === "local-folder"
      ? value.backend
      : value?.enabled === true ? "cloudflare" : "off";
    return {
      backend,
      audioEnabled: value?.audioEnabled === true,
      ...(typeof value?.driveEmail === "string" && value.driveEmail ? { driveEmail: value.driveEmail } : {}),
    };
  } catch (error) {
    console.error("Could not read sync settings", error);
    return { backend: "off", audioEnabled: false };
  }
};

export const syncBackendActive = (): boolean => readSyncPreferences().backend !== "off";

export async function readSyncMeta(backend: SyncBackend): Promise<SyncMeta | undefined> {
  const metaKey = `state:${backend}`;
  let meta = await readValue<SyncMeta>(META, metaKey);
  if (!meta && backend === "cloudflare") meta = await readValue<SyncMeta>(META, "state");
  return meta ? { ...meta, key: metaKey } : undefined;
}

export async function isStoreDirtyForBackend(store: LessonStore, backend: SyncBackend): Promise<boolean> {
  return storeIsDirty(store, await readSyncMeta(backend));
}

export function writeSyncPreferences(value: SyncPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(value));
    window.dispatchEvent(new Event(SYNC_PREFS_EVENT));
  } catch (error) {
    console.error("Could not save sync settings", error);
    throw new Error("Không lưu được cài đặt đồng bộ trên máy này.");
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "key" });
      if (!db.objectStoreNames.contains(REVISIONS)) db.createObjectStore(REVISIONS, { keyPath: "key" });
      if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Không mở được bộ nhớ đồng bộ."));
  });
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Không đọc được bộ nhớ đồng bộ."));
  });
}

async function readValue<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await requestValue(db.transaction(storeName, "readonly").objectStore(storeName).get(key));
  } finally {
    db.close();
  }
}

async function readAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  try {
    return await requestValue(db.transaction(storeName, "readonly").objectStore(storeName).getAll());
  } finally {
    db.close();
  }
}

async function writeValues(storeName: string, values: object[]): Promise<void> {
  const db = await openDb();
  try {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    values.forEach((value) => store.put(value));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Không lưu được bộ nhớ đồng bộ."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Đã hủy lưu bộ nhớ đồng bộ."));
    });
  } finally {
    db.close();
  }
}

function base64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const revisionKey = (deviceId: string, lessonId: string, kind: LessonRevision["kind"]) => `${deviceId}:${kind}:${base64Url(lessonId)}`;

function isRevision(value: unknown): value is LessonRevision {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<LessonRevision>;
  if (item.formatVersion !== 1 || typeof item.deviceId !== "string" || typeof item.entityId !== "string"
    || typeof item.changedAt !== "string" || !Number.isFinite(Date.parse(item.changedAt)) || typeof item.revisionId !== "string") return false;
  if (item.kind === "tombstone") return true;
  if (item.kind === "lesson") return isLessonStore({ version: 1, lessons: [(item as Extract<LessonRevision, { kind: "lesson" }>).lesson] });
  if (item.kind !== "progress" || !item.fields || typeof item.fields !== "object" || Array.isArray(item.fields)) return false;
  return Object.entries(item.fields).every(([key, raw]) => {
    if (!/^(lesson:(currentIndex|completed)|pair:.{1,200}:(difficult|stats|review)|pair:.{1,200}:attempt:.{1,200}|pair:.{1,200}:grade:.{1,200})$/.test(key) || !raw || typeof raw !== "object") return false;
    const field = raw as Partial<ProgressField>;
    if (typeof field.changedAt !== "string" || !Number.isFinite(Date.parse(field.changedAt))
      || typeof field.deviceId !== "string" || typeof field.revisionId !== "string") return false;
    if (key === "lesson:currentIndex") return Number.isInteger(field.value) && Number(field.value) >= 0;
    if (key === "lesson:completed" || key.endsWith(":difficult")) return typeof field.value === "boolean";
    if (key.endsWith(":stats")) {
      const stats = field.value as { attempts?: unknown; best?: unknown; last?: unknown } | null;
      return stats === null || Boolean(stats && Number.isInteger(stats.attempts) && Number(stats.attempts) >= 0
        && Number.isFinite(stats.best) && Number(stats.best) >= 0 && Number(stats.best) <= 1
        && Number.isFinite(stats.last) && Number(stats.last) >= 0 && Number(stats.last) <= 1);
    }
    if (key.endsWith(":review")) {
      const review = field.value as { step?: unknown; due?: unknown } | null;
      return review === null || Boolean(review && Number.isInteger(review.step) && Number(review.step) >= 0 && Number.isFinite(review.due));
    }
    if (key.includes(":grade:")) {
      const grade = field.value as { id?: unknown; at?: unknown; ok?: unknown } | null;
      if (grade === null) return true;
      return Boolean(grade && typeof grade.id === "string" && grade.id !== "" && typeof grade.at === "string" && Number.isFinite(Date.parse(grade.at)) && typeof grade.ok === "boolean");
    }
    if (key.includes(":attempt:")) {
      const attempt = field.value as { id?: unknown; at?: unknown; score?: unknown; count?: unknown; best?: unknown } | null;
      if (attempt === null) return true;
      return Boolean(attempt && typeof attempt.id === "string" && typeof attempt.at === "string"
        && Number.isFinite(Date.parse(attempt.at)) && Number.isFinite(attempt.score)
        && Number(attempt.score) >= 0 && Number(attempt.score) <= 1
        && (attempt.count === undefined || (Number.isInteger(attempt.count) && Number(attempt.count) > 0))
        && (attempt.best === undefined || (Number.isFinite(attempt.best) && Number(attempt.best) >= 0 && Number(attempt.best) <= 1)));
    }
    return false;
  });
}

function makeRevision(deviceId: string, lesson: Lesson, now: number): LessonRevision {
  return {
    formatVersion: 1,
    deviceId,
    entityId: lesson.id,
    changedAt: new Date(now).toISOString(),
    revisionId: crypto.randomUUID(),
    kind: "lesson",
    lesson: lessonContent(lesson),
  };
}

function makeProgressRevision(
  deviceId: string,
  lesson: Lesson,
  now: number,
  previous: Extract<LessonRevision, { kind: "progress" }> | undefined,
  known: Extract<LessonRevision, { kind: "progress" }>[],
): Extract<LessonRevision, { kind: "progress" }> {
  const fields: Record<string, ProgressField> = { ...(previous?.fields ?? {}) };
  const current = progressValues(lesson, deviceId);
  const currentKeys = new Set(Object.keys(current));
  for (const item of known) {
    for (const [key, field] of Object.entries(item.fields)) {
      if ((key.includes(":attempt:") || key.includes(":grade:")) && field.value !== null && !currentKeys.has(key)) current[key] = null;
    }
  }
  for (const [key, value] of Object.entries(current)) {
    if (previous?.fields[key] && stableJson(previous.fields[key].value) === stableJson(value)) continue;
    fields[key] = { changedAt: new Date(now).toISOString(), deviceId, revisionId: crypto.randomUUID(), value };
  }
  return {
    formatVersion: 1,
    deviceId,
    entityId: lesson.id,
    changedAt: Object.values(fields).map((field) => field.changedAt).sort().at(-1) ?? new Date(now).toISOString(),
    revisionId: crypto.randomUUID(),
    kind: "progress",
    fields,
  };
}

function compareProgressFields(a: ProgressField, b: ProgressField): number {
  return a.changedAt.localeCompare(b.changedAt)
    || a.deviceId.localeCompare(b.deviceId)
    || a.revisionId.localeCompare(b.revisionId);
}

function mergeProgressRevisions(
  local: Extract<LessonRevision, { kind: "progress" }>,
  remote: Extract<LessonRevision, { kind: "progress" }>,
): Extract<LessonRevision, { kind: "progress" }> {
  const fields = { ...local.fields };
  for (const [key, candidate] of Object.entries(remote.fields)) {
    const current = fields[key];
    if (!current || compareProgressFields(current, candidate) < 0) fields[key] = candidate;
  }
  const newestField = Object.values(fields).sort(compareProgressFields).at(-1);
  return {
    ...local,
    changedAt: newestField?.changedAt ?? local.changedAt,
    revisionId: newestField?.revisionId ?? local.revisionId,
    fields,
  };
}

function makeTombstone(deviceId: string, lessonId: string, now: number): LessonRevision {
  return {
    formatVersion: 1,
    deviceId,
    entityId: lessonId,
    changedAt: new Date(now).toISOString(),
    revisionId: crypto.randomUUID(),
    kind: "tombstone",
  };
}

async function workerFetch(config: { url: string; key: string }, path: string, init: RequestInit = {}): Promise<Response> {
  const origin = normalizeWorkerUrl(config.url);
  if (!origin || !config.key) throw new Error("Cần địa chỉ Worker và app key để đồng bộ.");
  const response = await fetch(`${origin}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.key}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    signal: init.signal ?? AbortSignal.timeout(20_000),
  });
  if (response.status === 409) throw new Error("Worker có định dạng đồng bộ mới hơn. Hãy cập nhật Worker trước.");
  if (!response.ok) {
    const error = response.status === 429 ? "Worker đã hết lượt ghi hôm nay." : `Worker trả lỗi ${response.status}.`;
    throw new Error(error);
  }
  return response;
}

async function listRemote(config: { url: string; key: string }): Promise<{ keys: string[]; records: LessonRevision[] }> {
  const keys: string[] = [];
  let cursor = "";
  do {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (cursor) query.set("cursor", cursor);
    const page = await (await workerFetch(config, `/sync?${query}`)).json() as { keys?: unknown; cursor?: unknown; complete?: unknown };
    if (!Array.isArray(page.keys) || page.keys.some((key) => typeof key !== "string") || typeof page.complete !== "boolean") {
      throw new Error("Worker trả dữ liệu đồng bộ không đúng dạng.");
    }
    keys.push(...page.keys as string[]);
    cursor = typeof page.cursor === "string" ? page.cursor : "";
    if (!page.complete && !cursor) throw new Error("Worker chưa trả mã trang tiếp theo.");
  } while (cursor);

  const records = await Promise.all(keys.map(async (key) => {
    const result = await workerFetch(config, `/sync/${encodeURIComponent(key)}`);
    const record: unknown = await result.json();
    if (!isRevision(record)) throw new Error("Worker có bản ghi đồng bộ sai dạng.");
    return record;
  }));
  return { keys, records };
}

type RevisionRemote = {
  list: () => Promise<{ keys: string[]; records: LessonRevision[] }>;
  put: (key: string, record: LessonRevision) => Promise<void>;
  deleteAll: () => Promise<void>;
};

async function readOrCreateDeviceId(): Promise<string> {
  const saved = await readValue<{ key: string; deviceId: string }>(META, "device");
  if (saved?.deviceId) return saved.deviceId;
  const legacy = await readValue<SyncMeta>(META, "state");
  const deviceId = legacy?.deviceId ?? crypto.randomUUID();
  await writeValues(META, [{ key: "device", deviceId }]);
  return deviceId;
}

async function makeRevisionRemote(backend: SyncBackend, interactive = false): Promise<RevisionRemote> {
  if (backend === "google-drive") {
    const token = await getDriveToken();
    const folders = await ensureDriveFolders(token);
    const fileIds = new Map<string, string>();
    return {
      list: async () => {
        const files = await listDriveFiles(token, `'${folders.syncId}' in parents and trashed = false`);
        const keys: string[] = [];
        const records: LessonRevision[] = [];
        for (const file of files) {
          const key = revisionKeyFromFileName(file.name);
          if (!key || file.mimeType === "application/vnd.google-apps.folder") continue;
          fileIds.set(key, file.id);
          const text = await downloadDriveFile(token, file.id).then((blob) => blob.text());
          let parsed: unknown;
          try {
            parsed = JSON.parse(text);
          } catch {
            console.error("Drive revision file is not JSON, skipped", file.name);
            continue;
          }
          const formatVersion = (parsed as { formatVersion?: unknown }).formatVersion;
          if (typeof formatVersion === "number" && formatVersion > 1) throw new Error("Dữ liệu trên Drive có định dạng mới hơn. Hãy cập nhật app trước.");
          if (!isRevision(parsed)) {
            console.error("Drive revision file skipped", file.name);
            continue;
          }
          keys.push(key);
          records.push(parsed);
        }
        return { keys, records };
      },
      put: async (key, record) => {
        const content = new Blob([JSON.stringify(record)], { type: "application/json" });
        const saved = await uploadDriveFile(token, {
          folderId: folders.syncId,
          name: revisionFileName(key),
          content,
          mimeType: "application/json",
          existingId: fileIds.get(key),
        });
        fileIds.set(key, saved.id);
      },
      deleteAll: async () => {
        await deleteDriveFolderFiles(token, folders.syncId);
        await deleteDriveFolderFiles(token, folders.audioId);
        resetDriveFoldersCache();
      },
    };
  }
  if (backend === "local-folder") {
    // ADR 0124 + perf gate: dynamic import keeps the folder module out of the home bundle.
    const { FolderGoneError, FolderPermissionError, loadFolderStore } = await import("./local-folder");
    const store = await loadFolderStore({ interactive });
    if (!store) throw new FolderGoneError("(chưa chọn)");
    return {
      list: async () => {
        const files = await store.listFiles().catch((error: unknown) => {
          if (error instanceof FolderPermissionError) throw error;
          throw new FolderGoneError(store.dirName);
        });
        const keys: string[] = [];
        const records: LessonRevision[] = [];
        for (const file of files) {
          const key = revisionKeyFromFileName(file.name);
          if (!key) continue;
          let parsed: unknown;
          try { parsed = JSON.parse(file.text); } catch { console.error("Local-folder revision file is not JSON, skipped", file.name); continue; }
          const formatVersion = (parsed as { formatVersion?: unknown }).formatVersion;
          if (typeof formatVersion === "number" && formatVersion > 1) throw new Error("Dữ liệu trong thư mục có định dạng mới hơn. Hãy cập nhật app trước.");
          if (!isRevision(parsed)) { console.error("Local-folder revision file skipped", file.name); continue; }
          keys.push(key);
          records.push(parsed);
        }
        return { keys, records };
      },
      put: async (key, record) => { await store.writeFile(revisionFileName(key), JSON.stringify(record)); },
      deleteAll: async () => {
        for (const file of await store.listFiles()) {
          if (revisionKeyFromFileName(file.name)) await store.deleteFile(file.name);
        }
      },
    };
  }
  const cloud = readCloudConfig();
  const config = { url: cloud.url, key: cloud.key };
  const health = await (await workerFetch(config, "/health")).json() as { features?: unknown };
  if (!Array.isArray(health.features) || !health.features.includes("sync")) {
    throw new Error("Worker chưa hỗ trợ đồng bộ. Hãy cập nhật Worker từ trang Cài đặt.");
  }
  return {
    list: () => listRemote(config),
    put: async (key, record) => {
      await workerFetch(config, `/sync/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(record) });
    },
    deleteAll: async () => {
      await workerFetch(config, "/sync", { method: "DELETE" });
    },
  };
}

// ADR 0091: the daily write counter keys on the device-local calendar day (localDayKey),
// the same 00:00-local boundary formatQuotaReset (ADR 0090) names in its notice.
const writeDayKey = (now: number): string => localDayKey(now);

export async function syncLessonStore(store: LessonStore, now = Date.now(), options: { interactive?: boolean } = {}): Promise<{ store: LessonStore; summary: SyncSummary; deviceId: string }> {
  const prefs = readSyncPreferences();
  if (prefs.backend === "off") throw new Error("Đồng bộ đang tắt.");
  const backend = prefs.backend;
  const backendRemote = await makeRevisionRemote(backend, options.interactive ?? false);
  const metaKey = `state:${backend}`;
  const deviceId = await readOrCreateDeviceId();
  let loadedMeta = await readValue<SyncMeta>(META, metaKey);
  if (!loadedMeta && backend === "cloudflare") loadedMeta = await readValue<SyncMeta>(META, "state");
  let meta: SyncMeta = loadedMeta
    ? { ...loadedMeta, key: metaKey, deviceId: loadedMeta.deviceId || deviceId }
    : { key: metaKey, deviceId, initialized: false, lastApplied: {}, writeDay: writeDayKey(now), writesToday: 0 };
  if (meta.writeDay !== writeDayKey(now)) meta = { ...meta, writeDay: writeDayKey(now), writesToday: 0 };

  if (!meta.initialized) {
    const snapshotKey = `first-sync:${backend}`;
    let savedSnapshot = await readValue<Snapshot>(SNAPSHOTS, snapshotKey);
    if (!savedSnapshot && backend === "cloudflare") savedSnapshot = await readValue<Snapshot>(SNAPSHOTS, "first-sync");
    if (!savedSnapshot || savedSnapshot.expiresAt < now) {
      const snapshot: Snapshot = { key: snapshotKey, expiresAt: now + 7 * 24 * 60 * 60 * 1000, store };
      await writeValues(SNAPSHOTS, [snapshot]);
    }
  }

  const stored = await readAll<StoredRevision>(REVISIONS);
  const own = new Map(stored.filter((item) => item.revision.deviceId === meta!.deviceId).map((item) => [`${item.revision.kind}:${item.revision.entityId}`, item]));
  const previous = meta.lastApplied;
  const nextRevisions = [...stored];
  const localRecords = new Map(own);
  for (const lesson of store.lessons) {
    const currentFingerprint = fingerprint(lesson, meta.deviceId);
    const applied = previousFingerprint(previous[lesson.id]);
    if (!meta.initialized || !applied || applied.content !== currentFingerprint.content) {
      const record = makeRevision(meta.deviceId, lesson, now);
      const key = revisionKey(meta.deviceId, lesson.id, record.kind);
      const entry = { key, revision: record };
      localRecords.set(`${record.kind}:${lesson.id}`, entry);
      const index = nextRevisions.findIndex((item) => item.key === key);
      if (index >= 0) nextRevisions[index] = entry;
      else nextRevisions.push(entry);
    }
    const priorProgress = localRecords.get(`progress:${lesson.id}`)?.revision;
    const priorProgressRevision = priorProgress?.kind === "progress" ? priorProgress : undefined;
    if (!meta.initialized || !applied || applied.progress !== currentFingerprint.progress) {
      const knownProgress = stored
        .map((item) => item.revision)
        .filter((record): record is Extract<LessonRevision, { kind: "progress" }> => record.kind === "progress" && record.entityId === lesson.id);
      const record = makeProgressRevision(meta.deviceId, lesson, now, priorProgressRevision, knownProgress);
      const key = revisionKey(meta.deviceId, lesson.id, record.kind);
      const entry = { key, revision: record };
      localRecords.set(`${record.kind}:${lesson.id}`, entry);
      const index = nextRevisions.findIndex((item) => item.key === key);
      if (index >= 0) nextRevisions[index] = entry;
      else nextRevisions.push(entry);
    }
  }
  for (const [lessonId, applied] of Object.entries(previous)) {
    if (applied && !store.lessons.some((lesson) => lesson.id === lessonId)
      && !localRecords.has(`tombstone:${lessonId}`)) {
      const record = makeTombstone(meta.deviceId, lessonId, now);
      const key = revisionKey(meta.deviceId, lessonId, record.kind);
      const entry = { key, revision: record };
      localRecords.set(`${record.kind}:${lessonId}`, entry);
      const index = nextRevisions.findIndex((item) => item.key === key);
      if (index >= 0) nextRevisions[index] = entry;
      else nextRevisions.push(entry);
    }
  }
  await writeValues(REVISIONS, nextRevisions);

  const remote = await backendRemote.list();
  const remoteByKey = new Map(remote.keys.map((key, index) => [key, remote.records[index]]));
  let uploaded = 0;
  for (const item of localRecords.values()) {
    const key = item.key;
    let remoteRecord = remoteByKey.get(key);
    if (remoteRecord?.kind === "progress" && item.revision.kind === "progress") {
      const mergedProgress = mergeProgressRevisions(item.revision, remoteRecord);
      item.revision = mergedProgress;
      remoteRecord = mergedProgress;
      const localIndex = nextRevisions.findIndex((entry) => entry.key === key);
      if (localIndex >= 0) nextRevisions[localIndex] = { key, revision: mergedProgress };
      else nextRevisions.push({ key, revision: mergedProgress });
    }
    if (remoteRecord && compareRevisions(item.revision, remoteRecord) < 0) {
      const localIndex = nextRevisions.findIndex((entry) => entry.key === key);
      if (localIndex >= 0) nextRevisions[localIndex] = { key, revision: remoteRecord };
      localRecords.set(`${remoteRecord.kind}:${item.revision.entityId}`, { key, revision: remoteRecord });
      continue;
    }
    if (remoteRecord && stableJson(remoteRecord) === stableJson(item.revision)) continue;
    if (meta.writesToday >= MAX_DAILY_WRITES) throw new SyncQuotaError();
    await backendRemote.put(key, item.revision);
    uploaded += 1;
    meta = { ...meta, writesToday: meta.writesToday + 1 };
    await writeValues(META, [meta]);
  }
  remote.records.forEach((revision, index) => {
    const key = remote.keys[index];
    const localIndex = nextRevisions.findIndex((item) => item.key === key);
    if (localIndex < 0) {
      nextRevisions.push({ key, revision });
      return;
    }
    const current = nextRevisions[localIndex].revision;
    if (current.kind === "progress" && revision.kind === "progress") {
      nextRevisions[localIndex] = { key, revision: mergeProgressRevisions(current, revision) };
    } else if (compareRevisions(current, revision) < 0) {
      nextRevisions[localIndex] = { key, revision };
    }
  });
  await writeValues(REVISIONS, nextRevisions);

  const merged = mergeLessonRevisions(store, [...nextRevisions.map((item) => item.revision), ...remote.records], now);
  const lastApplied = Object.fromEntries(merged.lessons.map((lesson) => [lesson.id, fingerprint(lesson, meta!.deviceId)]));
  const summary = { uploaded, downloaded: Math.max(0, merged.lessons.length - store.lessons.length), total: remote.records.length };
  await writeValues(META, [{ ...meta, initialized: true, lastApplied, lastSyncSuccessAt: now }]);
  return { store: merged, summary, deviceId: meta.deviceId };
}

export async function readFirstSyncSnapshot(backend: SyncBackend = "cloudflare", now = Date.now()): Promise<LessonStore | null> {
  const snapshotKey = `first-sync:${backend}`;
  let snapshot = await readValue<Snapshot>(SNAPSHOTS, snapshotKey);
  let foundKey = snapshotKey;
  if (!snapshot && backend === "cloudflare") {
    snapshot = await readValue<Snapshot>(SNAPSHOTS, "first-sync");
    foundKey = "first-sync";
  }
  if (!snapshot) return null;
  if (snapshot.expiresAt < now) {
    const db = await openDb();
    try {
      const transaction = db.transaction(SNAPSHOTS, "readwrite");
      transaction.objectStore(SNAPSHOTS).delete(foundKey);
    } finally {
      db.close();
    }
    return null;
  }
  return snapshot.store;
}

export async function deleteRemoteSyncData(): Promise<void> {
  const cloud = readCloudConfig();
  await workerFetch({ url: cloud.url, key: cloud.key }, "/sync", { method: "DELETE" });
}

export async function deleteActiveSyncData(): Promise<void> {
  const active = readSyncPreferences().backend;
  if (active === "google-drive" || active === "local-folder") {
    const remote = await makeRevisionRemote(active);
    await remote.deleteAll();
    return;
  }
  await deleteRemoteSyncData();
}

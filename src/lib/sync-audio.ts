import { deleteAudio, getAudio, listAudio, saveAudio } from "./audio-store";
import type { CloudConfig } from "./speech/cloud";
import { normalizeWorkerUrl, readCloudConfig } from "./speech/cloud";
import { listClips, putClip } from "./voice-cache";
import { getDriveToken } from "./drive/auth";
import {
  deleteDriveFile,
  downloadDriveFile,
  ensureDriveFolders,
  listDriveFiles,
  parseRecordingFileName,
  recordingFileName,
  uploadDriveFile,
  voiceFileName,
  type DriveFileInfo,
} from "./drive/drive";

const PREFS_KEY = "kwankii.sync.v1";
const PAGE_SIZE = 100;
const AUDIO_BUDGET = 600 * 1024 * 1024;

type RemoteAudio = {
  id: string;
  kind: "recording" | "voice";
  size: number;
  updatedAt: string;
  lessonId?: string;
  durationMs?: number;
  clipKey?: string;
};

type AudioMetadata = Pick<RemoteAudio, "updatedAt" | "lessonId" | "durationMs" | "clipKey">;

type AudioRemote = {
  list: () => Promise<RemoteAudio[]>;
  put: (id: string, blob: Blob, kind: RemoteAudio["kind"], metadata: AudioMetadata) => Promise<void>;
  read: (id: string) => Promise<Blob | null>;
  remove: (id: string) => Promise<void>;
};

function readAudioPrefs(): { backend: "cloudflare" | "google-drive" | "off"; audioEnabled: boolean } {
  try {
    const value = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as { backend?: unknown; enabled?: unknown; audioEnabled?: unknown } | null;
    const backend = value?.backend === "google-drive" || value?.backend === "cloudflare"
      ? value.backend
      : value?.enabled === true ? "cloudflare" as const : "off" as const;
    return { backend, audioEnabled: value?.audioEnabled === true };
  } catch (error) {
    console.error("Could not read audio sync settings", error);
    return { backend: "off", audioEnabled: false };
  }
}

function audioSyncEnabled(): boolean {
  const prefs = readAudioPrefs();
  return prefs.backend !== "off" && prefs.audioEnabled;
}

function workerOrigin(config: CloudConfig): string {
  const origin = normalizeWorkerUrl(config.url);
  if (!origin || !config.key) throw new Error("Cần địa chỉ Worker và app key để đồng bộ âm thanh.");
  return origin;
}

async function workerRequest(config: CloudConfig, path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${workerOrigin(config)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.key}`,
      ...(init?.body && !(init.body instanceof Blob) ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    signal: init?.signal ?? AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 413) throw new Error("Worker đã hết ngân sách âm thanh hoặc tệp vượt giới hạn.");
    if (response.status === 409) throw new Error("Worker có định dạng đồng bộ mới hơn. Hãy cập nhật Worker trước.");
    throw new Error(`Worker trả lỗi ${response.status} khi đồng bộ âm thanh.`);
  }
  return response;
}

async function listWorkerAudio(config: CloudConfig): Promise<RemoteAudio[]> {
  const items: RemoteAudio[] = [];
  let cursor = "";
  do {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (cursor) query.set("cursor", cursor);
    const page = await (await workerRequest(config, `/sync/audio?${query}`)).json() as {
      keys?: unknown;
      cursor?: unknown;
      complete?: unknown;
    };
    if (!Array.isArray(page.keys) || typeof page.complete !== "boolean"
      || page.keys.some((item) => !item || typeof item !== "object" || typeof item.id !== "string"
        || (item.kind !== "recording" && item.kind !== "voice") || !Number.isFinite(item.size)
        || typeof item.updatedAt !== "string")) {
      throw new Error("Worker trả danh sách âm thanh không đúng dạng.");
    }
    items.push(...page.keys as RemoteAudio[]);
    cursor = typeof page.cursor === "string" ? page.cursor : "";
    if (!page.complete && !cursor) throw new Error("Worker chưa trả mã trang âm thanh tiếp theo.");
  } while (cursor);
  return items;
}

function encode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function canonicalAudioId(file: DriveFileInfo): string | null {
  if (file.name.startsWith("voice_")) return `voice:${file.name.slice("voice_".length, -6)}`;
  const parsed = parseRecordingFileName(file.name);
  if (parsed) return `recording:${parsed.deviceId}:${encode(parsed.lessonId)}`;
  return null;
}

async function makeAudioRemote(): Promise<AudioRemote> {
  const backend = readAudioPrefs().backend;
  if (backend === "google-drive") {
    const token = await getDriveToken();
    const folders = await ensureDriveFolders(token);
    const fileIds = new Map<string, string>();
    const listFiles = async () => {
      const files = await listDriveFiles(token, `'${folders.audioId}' in parents and trashed = false`);
      fileIds.clear();
      for (const file of files) {
        const id = canonicalAudioId(file);
        if (id) fileIds.set(id, file.id);
      }
      return files;
    };
    return {
      list: async () => {
        const files = await listFiles();
        const items: RemoteAudio[] = [];
        for (const file of files) {
          if (file.name.startsWith("voice_") && file.name.endsWith(".audio")) {
            items.push({ id: `voice:${file.name.slice("voice_".length, -6)}`, kind: "voice", size: file.size, updatedAt: file.modifiedTime });
          } else {
            const parsed = parseRecordingFileName(file.name);
            if (!parsed) continue;
            items.push({
              id: `recording:${parsed.deviceId}:${encode(parsed.lessonId)}`,
              kind: "recording",
              size: file.size,
              updatedAt: new Date(parsed.updatedAtMs).toISOString(),
              lessonId: parsed.lessonId,
              durationMs: parsed.durationMs,
            });
          }
        }
        return items;
      },
      put: async (id, blob, kind, metadata) => {
        const name = kind === "voice"
          ? voiceFileName(id.slice("voice:".length))
          : recordingFileName(id.slice("recording:".length).split(":")[0], metadata.lessonId ?? "", Date.parse(metadata.updatedAt), metadata.durationMs ?? 0);
        const saved = await uploadDriveFile(token, {
          folderId: folders.audioId,
          name,
          content: blob,
          mimeType: blob.type || "application/octet-stream",
          existingId: fileIds.get(id),
        });
        fileIds.set(id, saved.id);
      },
      read: async (id) => {
        if (!fileIds.has(id)) await listFiles();
        const fileId = fileIds.get(id);
        if (!fileId) return null;
        return downloadDriveFile(token, fileId);
      },
      remove: async (id) => {
        if (!fileIds.has(id)) await listFiles();
        const fileId = fileIds.get(id);
        if (fileId) await deleteDriveFile(token, fileId);
        fileIds.delete(id);
      },
    };
  }
  const config = readCloudConfig();
  return {
    list: () => listWorkerAudio(config),
    put: async (id, blob, kind, metadata) => {
      const query = new URLSearchParams({ kind, updatedAt: metadata.updatedAt });
      if (metadata.lessonId) query.set("lessonId", metadata.lessonId);
      if (metadata.durationMs !== undefined) query.set("durationMs", String(metadata.durationMs));
      if (metadata.clipKey) query.set("clipKey", metadata.clipKey);
      await workerRequest(config, `/sync/audio/${encodeURIComponent(id)}?${query}`, { method: "PUT", body: blob });
    },
    read: async (id) => {
      const response = await fetch(`${workerOrigin(config)}/sync/audio/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${config.key}` },
        signal: AbortSignal.timeout(30_000),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Worker trả lỗi ${response.status} khi đồng bộ âm thanh.`);
      return response.blob();
    },
    remove: async (id) => {
      await workerRequest(config, `/sync/audio/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
  };
}

export async function uploadSyncedAudio(deviceId: string, currentLessonIds: Set<string>): Promise<void> {
  if (!audioSyncEnabled()) return;
  const remote = await makeAudioRemote();
  const items = await remote.list();
  const byId = new Map(items.map((item) => [item.id, item]));
  let total = items.reduce((sum, item) => sum + item.size, 0);
  const putWithinBudget = async (id: string, blob: Blob, kind: RemoteAudio["kind"], metadata: AudioMetadata) => {
    const existing = byId.get(id);
    const nextTotal = total - (existing?.size ?? 0) + blob.size;
    if (nextTotal > AUDIO_BUDGET) throw new Error("Thư mục đồng bộ đã chạm trần 600 MB cho âm thanh.");
    await remote.put(id, blob, kind, metadata);
    total = nextTotal;
    byId.set(id, { id, kind, size: blob.size, ...metadata });
  };

  const recordings = (await listAudio()).filter((recording) => currentLessonIds.has(recording.lessonId));
  for (const recording of recordings) {
    const id = `recording:${deviceId}:${encode(recording.lessonId)}`;
    const updatedAt = recording.createdAt;
    const existing = byId.get(id);
    if (existing?.size === recording.blob.size && existing.updatedAt === updatedAt) continue;
    await putWithinBudget(id, recording.blob, "recording", {
      updatedAt,
      lessonId: recording.lessonId,
      durationMs: recording.durationMs,
    });
  }

  const clips = await listClips();
  for (const clip of clips) {
    const id = `voice:${await sha256(clip.key)}`;
    const existing = byId.get(id);
    if (existing?.size === clip.size && (existing.clipKey === clip.key || existing.clipKey === undefined)) continue;
    await putWithinBudget(id, clip.blob, "voice", {
      updatedAt: new Date(clip.lastUsed).toISOString(),
      clipKey: clip.key,
    });
  }

  for (const item of items) {
    if (item.kind === "recording" && item.lessonId && !currentLessonIds.has(item.lessonId)) {
      await remote.remove(item.id);
      await deleteAudio(item.lessonId);
    }
  }
}

export async function downloadSyncedRecording(lessonId: string): Promise<void> {
  if (!audioSyncEnabled()) return;
  const remote = await makeAudioRemote();
  const newest = (await remote.list())
    .filter((item) => item.kind === "recording" && item.lessonId === lessonId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (!newest) return;
  const local = await getAudio(lessonId);
  if (local && Date.parse(local.createdAt) >= Date.parse(newest.updatedAt)) return;
  const blob = await remote.read(newest.id);
  if (!blob) return;
  await saveAudio({
    lessonId,
    blob,
    durationMs: newest.durationMs ?? 0,
    createdAt: newest.updatedAt,
  });
}

export async function downloadSyncedVoiceClip(key: string): Promise<Blob | undefined> {
  if (!audioSyncEnabled()) return undefined;
  const remote = await makeAudioRemote();
  const blob = await remote.read(`voice:${await sha256(key)}`);
  if (!blob) return undefined;
  await putClip(key, blob, Date.now());
  return blob;
}

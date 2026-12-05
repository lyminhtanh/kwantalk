import { deleteAudio, getAudio, listAudio, saveAudio } from "./audio-store";
import type { CloudConfig } from "./speech/cloud";
import { normalizeWorkerUrl } from "./speech/cloud";
import { listClips, putClip } from "./voice-cache";

const PREFS_KEY = "kwankii.sync.v1";
const PAGE_SIZE = 100;

type RemoteAudio = {
  id: string;
  kind: "recording" | "voice";
  size: number;
  updatedAt: string;
  lessonId?: string;
  durationMs?: number;
  clipKey?: string;
};

function audioSyncEnabled(): boolean {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as { enabled?: unknown; audioEnabled?: unknown } | null;
    return prefs?.enabled === true && prefs.audioEnabled === true;
  } catch (error) {
    console.error("Could not read audio sync settings", error);
    return false;
  }
}

function workerOrigin(config: CloudConfig): string {
  const origin = normalizeWorkerUrl(config.url);
  if (!origin || !config.key) throw new Error("Cần địa chỉ Worker và app key để đồng bộ âm thanh.");
  return origin;
}

async function request(config: CloudConfig, path: string, init?: RequestInit): Promise<Response> {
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

async function listRemoteAudio(config: CloudConfig): Promise<RemoteAudio[]> {
  const items: RemoteAudio[] = [];
  let cursor = "";
  do {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (cursor) query.set("cursor", cursor);
    const page = await (await request(config, `/sync/audio?${query}`)).json() as {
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

async function putAudio(
  config: CloudConfig,
  id: string,
  blob: Blob,
  kind: RemoteAudio["kind"],
  metadata: Pick<RemoteAudio, "updatedAt" | "lessonId" | "durationMs" | "clipKey">,
): Promise<void> {
  const query = new URLSearchParams({ kind, updatedAt: metadata.updatedAt });
  if (metadata.lessonId) query.set("lessonId", metadata.lessonId);
  if (metadata.durationMs !== undefined) query.set("durationMs", String(metadata.durationMs));
  if (metadata.clipKey) query.set("clipKey", metadata.clipKey);
  await request(config, `/sync/audio/${encodeURIComponent(id)}?${query}`, { method: "PUT", body: blob });
}

async function readAudio(config: CloudConfig, id: string): Promise<Blob> {
  return (await request(config, `/sync/audio/${encodeURIComponent(id)}`)).blob();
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

export async function uploadSyncedAudio(config: CloudConfig, deviceId: string, currentLessonIds: Set<string>): Promise<void> {
  if (!audioSyncEnabled()) return;
  const remote = await listRemoteAudio(config);
  const remoteById = new Map(remote.map((item) => [item.id, item]));
  const recordings = (await listAudio()).filter((recording) => currentLessonIds.has(recording.lessonId));

  for (const recording of recordings) {
    const id = `recording:${deviceId}:${encode(recording.lessonId)}`;
    const updatedAt = recording.createdAt;
    const existing = remoteById.get(id);
    if (existing?.size === recording.blob.size && existing.updatedAt === updatedAt) continue;
    await putAudio(config, id, recording.blob, "recording", {
      updatedAt,
      lessonId: recording.lessonId,
      durationMs: recording.durationMs,
    });
  }

  const clips = await listClips();
  for (const clip of clips) {
    const id = `voice:${await sha256(clip.key)}`;
    const existing = remoteById.get(id);
    if (existing?.size === clip.size && existing.clipKey === clip.key) continue;
    await putAudio(config, id, clip.blob, "voice", {
      updatedAt: new Date(clip.lastUsed).toISOString(),
      clipKey: clip.key,
    });
  }

  for (const item of remote) {
    if (item.kind === "recording" && item.lessonId && !currentLessonIds.has(item.lessonId)) {
      await request(config, `/sync/audio/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      await deleteAudio(item.lessonId);
    }
  }
}

export async function downloadSyncedRecording(config: CloudConfig, lessonId: string): Promise<void> {
  if (!audioSyncEnabled()) return;
  const remote = (await listRemoteAudio(config))
    .filter((item) => item.kind === "recording" && item.lessonId === lessonId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const newest = remote[0];
  if (!newest) return;
  const local = await getAudio(lessonId);
  if (local && Date.parse(local.createdAt) >= Date.parse(newest.updatedAt)) return;
  const blob = await readAudio(config, newest.id);
  await saveAudio({
    lessonId,
    blob,
    durationMs: newest.durationMs ?? 0,
    createdAt: newest.updatedAt,
  });
}

async function readAudioIfPresent(config: CloudConfig, id: string): Promise<Blob | null> {
  const response = await fetch(`${workerOrigin(config)}/sync/audio/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${config.key}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Worker trả lỗi ${response.status} khi đồng bộ âm thanh.`);
  return response.blob();
}

export async function downloadSyncedVoiceClip(config: CloudConfig, key: string): Promise<Blob | undefined> {
  if (!audioSyncEnabled()) return undefined;
  const blob = await readAudioIfPresent(config, `voice:${await sha256(key)}`);
  if (!blob) return undefined;
  await putClip(key, blob, Date.now());
  return blob;
}

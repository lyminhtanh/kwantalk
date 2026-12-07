import { DriveReloginError, forgetDriveToken } from "./auth.ts";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveFileInfo = { id: string; name: string; mimeType: string; size: number; modifiedTime: string };
export type DriveFolders = { rootId: string; syncId: string; audioId: string };

async function driveFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init.headers },
    signal: init.signal ?? AbortSignal.timeout(30_000),
  });
  if (response.status === 401) {
    forgetDriveToken();
    throw new DriveReloginError();
  }
  if (!response.ok) throw new Error(`Drive trả lỗi ${response.status}.`);
  return response;
}

function parseFile(value: unknown): DriveFileInfo | null {
  if (!value || typeof value !== "object") return null;
  const item = value as { id?: unknown; name?: unknown; mimeType?: unknown; size?: unknown; modifiedTime?: unknown };
  if (typeof item.id !== "string" || typeof item.name !== "string") return null;
  return {
    id: item.id,
    name: item.name,
    mimeType: typeof item.mimeType === "string" ? item.mimeType : "",
    size: Number(item.size ?? 0),
    modifiedTime: typeof item.modifiedTime === "string" ? item.modifiedTime : "",
  };
}

const escapeQueryValue = (value: string) => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export async function listDriveFiles(token: string, query: string): Promise<DriveFileInfo[]> {
  const files: DriveFileInfo[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: query,
      fields: "nextPageToken,files(id,name,mimeType,size,modifiedTime)",
      pageSize: "1000",
      spaces: "drive",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const page = await (await driveFetch(token, `${API}/files?${params}`)).json() as { files?: unknown; nextPageToken?: unknown };
    if (!Array.isArray(page.files)) throw new Error("Drive trả danh sách tệp không đúng dạng.");
    for (const item of page.files) {
      const file = parseFile(item);
      if (file) files.push(file);
    }
    pageToken = typeof page.nextPageToken === "string" ? page.nextPageToken : "";
  } while (pageToken);
  return files;
}

export async function findDriveFolder(token: string, name: string, parentId?: string): Promise<DriveFileInfo | null> {
  const parentQuery = parentId ? ` and '${parentId}' in parents` : "";
  const files = await listDriveFiles(token, `name = '${escapeQueryValue(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false${parentQuery}`);
  return files[0] ?? null;
}

export async function createDriveFolder(token: string, name: string, parentId?: string): Promise<DriveFileInfo> {
  const body = { name, mimeType: FOLDER_MIME, ...(parentId ? { parents: [parentId] } : {}) };
  const created = parseFile(await (await driveFetch(token, `${API}/files`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })).json());
  if (!created) throw new Error("Drive không tạo được thư mục Kwankii.");
  return created;
}

async function ensureFolder(token: string, name: string, parentId?: string): Promise<DriveFileInfo> {
  return (await findDriveFolder(token, name, parentId)) ?? (await createDriveFolder(token, name, parentId));
}

let foldersCache: { token: string; promise: Promise<DriveFolders> } | null = null;

export function resetDriveFoldersCache(): void {
  foldersCache = null;
}

export function ensureDriveFolders(token: string): Promise<DriveFolders> {
  if (foldersCache?.token !== token) {
    foldersCache = {
      token,
      promise: (async () => {
        const root = await ensureFolder(token, "Kwankii");
        const [sync, audio] = await Promise.all([
          ensureFolder(token, "sync", root.id),
          ensureFolder(token, "audio", root.id),
        ]);
        return { rootId: root.id, syncId: sync.id, audioId: audio.id };
      })(),
    };
  }
  return foldersCache.promise;
}

export async function uploadDriveFile(
  token: string,
  input: { folderId: string; name: string; content: Blob; mimeType: string; existingId?: string },
): Promise<DriveFileInfo> {
  if (input.existingId) {
    const updated = parseFile(await (await driveFetch(token, `${UPLOAD}/files/${input.existingId}?uploadType=media`, {
      method: "PATCH",
      headers: { "Content-Type": input.mimeType },
      body: input.content,
      signal: AbortSignal.timeout(120_000),
    })).json());
    if (!updated) throw new Error("Drive không cập nhật được tệp đồng bộ.");
    return updated;
  }
  const boundary = `kwankii-${crypto.randomUUID()}`;
  const metadata = JSON.stringify({ name: input.name, parents: [input.folderId], mimeType: input.mimeType });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`,
    input.content,
    `\r\n--${boundary}--\r\n`,
  ], { type: `multipart/related; boundary=${boundary}` });
  const created = parseFile(await (await driveFetch(token, `${UPLOAD}/files?uploadType=multipart`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
    signal: AbortSignal.timeout(120_000),
  })).json());
  if (!created) throw new Error("Drive không tải được tệp đồng bộ.");
  return created;
}

export async function downloadDriveFile(token: string, fileId: string): Promise<Blob> {
  return (await driveFetch(token, `${API}/files/${fileId}?alt=media`, { signal: AbortSignal.timeout(120_000) })).blob();
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(token, `${API}/files/${fileId}`, { method: "DELETE" });
}

export async function deleteDriveFolderFiles(token: string, folderId: string): Promise<void> {
  const files = await listDriveFiles(token, `'${folderId}' in parents and trashed = false`);
  for (const file of files) {
    if (file.mimeType !== FOLDER_MIME) await deleteDriveFile(token, file.id);
  }
}

export const revisionFileName = (key: string) => `${encodeURIComponent(key)}.json`;

export function revisionKeyFromFileName(name: string): string | null {
  if (!name.endsWith(".json")) return null;
  try {
    return decodeURIComponent(name.slice(0, -5));
  } catch {
    return null;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

export function recordingFileName(deviceId: string, lessonId: string, updatedAtMs: number, durationMs: number): string {
  return `recording_${bytesToHex(new TextEncoder().encode(lessonId))}_${updatedAtMs}_${durationMs}_${deviceId}.audio`;
}

export function parseRecordingFileName(name: string): { lessonId: string; updatedAtMs: number; durationMs: number; deviceId: string } | null {
  if (!name.endsWith(".audio")) return null;
  const parts = name.slice(0, -6).split("_");
  if (parts.length !== 5 || parts[0] !== "recording") return null;
  const bytes = hexToBytes(parts[1]);
  const updatedAtMs = Number(parts[2]);
  const durationMs = Number(parts[3]);
  if (!bytes || !Number.isFinite(updatedAtMs) || !Number.isFinite(durationMs)) return null;
  return { lessonId: new TextDecoder().decode(bytes), updatedAtMs, durationMs, deviceId: parts[4] };
}

export const voiceFileName = (sha256: string) => `voice_${sha256}.audio`;

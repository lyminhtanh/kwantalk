import { type DirectoryEntry, type PublishMeta, type ReportReason, buildPublishBody, communitySourceId, entryOrigin } from "./community";
import { addImported, importKey, readImported } from "./feeds";
import { type Lesson, type LessonStore, uniqueTitle } from "./lessons";
import type { Readiness } from "./guide/flow/community-types";
import { normalizeWorkerUrl, readCloudConfig } from "./speech/cloud";

// Calls for public lessons (ADR 0014): the Directory to find them, the learner's own Worker to publish, and a publisher's Worker to import.

const DIRECTORY_KEY = "kwankii.directory.url";
const HIDDEN_KEY = "kwankii.community.hidden.v1";
const TIMEOUT_MS = 10_000;
const MAX_IMPORT_SENTENCES = 200;

/** The Directory address: one the learner set, else the one this build was made with. Empty means not set up. */
export function directoryUrl(): string {
  let saved = "";
  try {
    saved = localStorage.getItem(DIRECTORY_KEY) ?? "";
  } catch {
    saved = "";
  }
  return normalizeWorkerUrl(saved || process.env.NEXT_PUBLIC_DIRECTORY_URL || "");
}

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(`${status} ${code}`);
  }
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new ApiError(0, "offline");
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ApiError(0, "network");
  }
}

async function failure(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => ({}))) as { error?: unknown };
  return new ApiError(response.status, typeof body.error === "string" ? body.error : "error");
}

const jsonInit = (method: string, body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});

// ---- Directory ----

export async function searchDirectory(query: { q: string; level: string; offset: number; limit: number }): Promise<{ items: DirectoryEntry[]; total: number }> {
  const base = directoryUrl();
  if (!base) throw new ApiError(0, "no_directory");
  const params = new URLSearchParams({ limit: String(query.limit), offset: String(query.offset) });
  if (query.q) params.set("q", query.q);
  if (query.level) params.set("level", query.level);
  const response = await call(`${base}/search?${params}`);
  if (!response.ok) throw await failure(response);
  const body = (await response.json()) as { items?: DirectoryEntry[]; total?: number };
  return { items: Array.isArray(body.items) ? body.items : [], total: typeof body.total === "number" ? body.total : 0 };
}

export async function reportEntry(key: string, reason: ReportReason, note: string): Promise<void> {
  const base = directoryUrl();
  if (!base) throw new ApiError(0, "no_directory");
  const response = await call(`${base}/report`, jsonInit("POST", { key, reason, note: note.slice(0, 200) }));
  if (!response.ok) throw await failure(response);
}

/** The owner's contact address from the Directory, or "" when there is none or it cannot be read. */
export async function directoryContact(): Promise<string> {
  const base = directoryUrl();
  if (!base) return "";
  try {
    const response = await call(`${base}/about`);
    const body = (await response.json()) as { contact?: unknown };
    return typeof body.contact === "string" ? body.contact : "";
  } catch {
    return "";
  }
}

/** Tells the Directory to read one feed again. It trusts nothing from us, so anyone may ask. */
async function registerFeedUrl(feedUrl: string): Promise<void> {
  const base = directoryUrl();
  if (!base) throw new ApiError(0, "no_directory");
  const response = await call(`${base}/register`, jsonInit("POST", { feed: feedUrl }));
  if (!response.ok) throw await failure(response);
}

/** Tells the Directory to read the publisher's feed again. */
export async function registerFeed(workerUrl: string): Promise<void> {
  await registerFeedUrl(`${normalizeWorkerUrl(workerUrl)}/public/feed`);
}

const PENDING_KEY = "kwankii.directory.pending.v1";
const RETRY_DELAYS_MS = [1500, 4000];
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The feed Directory still owes a resync, or null. Stored when a publish/unpublish could not report it right away. */
export function readDirectoryPending(): string | null {
  try {
    const value = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null") as { feed?: unknown } | null;
    return typeof value?.feed === "string" && value.feed ? value.feed : null;
  } catch {
    return null;
  }
}

function markDirectoryPending(feedUrl: string): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ feed: feedUrl, at: new Date().toISOString() }));
  } catch {
    // A pending sync that cannot be stored is lost; the daily resync is the backstop.
  }
}

function clearDirectoryPending(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // Nothing to do: the next successful resync clears it again.
  }
}

/**
 * Tells the Directory to resync, retrying a few times. When every try fails the feed is
 * remembered and retried on the next app open (flushDirectoryPending), so an unpublish
 * does not linger in Directory results until the daily resync.
 */
export async function registerFeedWithRetry(workerUrl: string): Promise<boolean> {
  const origin = normalizeWorkerUrl(workerUrl);
  if (!origin) return false;
  const feedUrl = `${origin}/public/feed`;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1]);
    try {
      await registerFeedUrl(feedUrl);
      clearDirectoryPending();
      return true;
    } catch (error) {
      console.error("Could not tell the Directory", error);
    }
  }
  markDirectoryPending(feedUrl);
  return false;
}

/** Retries a remembered Directory resync. True when the Directory is in sync (nothing pending counts as in sync). */
export async function flushDirectoryPending(): Promise<boolean> {
  const feedUrl = readDirectoryPending();
  if (!feedUrl) return true;
  try {
    await registerFeedUrl(feedUrl);
    clearDirectoryPending();
    return true;
  } catch {
    return false;
  }
}

// ---- The learner's own Worker ----

/** Whether the saved Worker can publish. */
export async function publishReadiness(): Promise<Readiness> {
  const config = readCloudConfig();
  const base = normalizeWorkerUrl(config.url);
  if (!base || !config.key) return "no-worker";
  try {
    const response = await call(`${base}/health`, { headers: { Authorization: `Bearer ${config.key}` } });
    if (response.status === 401 || response.status === 403) return "rejected";
    if (!response.ok) return "offline";
    const body = (await response.json()) as { features?: unknown };
    return Array.isArray(body.features) && body.features.includes("public") ? "ok" : "no-kv";
  } catch {
    return "offline";
  }
}

function ownWorker(): { base: string; key: string } {
  const config = readCloudConfig();
  const base = normalizeWorkerUrl(config.url);
  if (!base || !config.key) throw new ApiError(0, "no_worker");
  return { base, key: config.key };
}

export async function publishToWorker(lesson: Lesson, meta: PublishMeta): Promise<void> {
  const { base, key } = ownWorker();
  const response = await call(`${base}/public/lessons/${encodeURIComponent(lesson.id)}`, jsonInit("PUT", buildPublishBody(lesson, meta), { Authorization: `Bearer ${key}` }));
  if (!response.ok) throw await failure(response);
}

export async function unpublishFromWorker(lessonId: string): Promise<void> {
  const { base, key } = ownWorker();
  const response = await call(`${base}/public/lessons/${encodeURIComponent(lessonId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${key}` } });
  if (!response.ok) throw await failure(response);
}

export const savedWorkerUrl = () => normalizeWorkerUrl(readCloudConfig().url);

// ---- Importing a lesson from a publisher's Worker ----

type PublicLesson = { id: string; title: string; sentences: { en: string; vi: string }[] };

/** Reads the full lesson from the address the Directory gave, and keeps only what a lesson may hold. */
export async function fetchPublicLesson(entry: DirectoryEntry): Promise<PublicLesson> {
  const { host, id } = entryOrigin(entry);
  if (!host || !id || !host.endsWith(".workers.dev")) throw new ApiError(0, "bad_address");
  const response = await call(`https://${host}/public/lessons/${id}`);
  if (!response.ok) throw await failure(response);
  const body = (await response.json()) as { id?: unknown; title?: unknown; _kwankii?: { sentences?: unknown } };
  const sentences = Array.isArray(body._kwankii?.sentences) ? body._kwankii.sentences : [];
  const pairs = sentences
    .map((pair: { en?: unknown; vi?: unknown }) => ({ en: typeof pair?.en === "string" ? pair.en.trim().slice(0, 500) : "", vi: typeof pair?.vi === "string" ? pair.vi.trim().slice(0, 500) : "" }))
    .filter((pair) => pair.en && pair.vi)
    .slice(0, MAX_IMPORT_SENTENCES);
  const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (!title || !pairs.length) throw new ApiError(0, "bad_lesson");
  return { id, title, sentences: pairs };
}

export const importKeyFor = (entry: DirectoryEntry) => {
  const { host, id } = entryOrigin(entry);
  return importKey(communitySourceId(host), id);
};

/** True when this lesson is already in the library, or was and has been deleted. */
export function alreadyImported(entry: DirectoryEntry, lessons: Lesson[]): boolean {
  const { host, id } = entryOrigin(entry);
  if (!host) return false;
  const source = communitySourceId(host);
  return readImported().has(importKey(source, id)) || lessons.some((lesson) => lesson.source?.feed === source && lesson.source.item === id);
}

/** An ordinary lesson that remembers where it came from. */
export function lessonFromPublic(item: PublicLesson, host: string, store: LessonStore, makeId: () => string = () => crypto.randomUUID()): Lesson {
  return {
    id: makeId(),
    title: uniqueTitle(item.title, store.lessons.map((lesson) => lesson.title)),
    createdAt: new Date().toISOString(),
    pairs: item.sentences.map((pair) => ({ id: makeId(), english: pair.en, vietnamese: pair.vi, difficult: false })),
    currentIndex: 0,
    completed: false,
    source: { feed: communitySourceId(host), item: item.id },
  };
}

export const markImported = (host: string, id: string) => addImported([importKey(communitySourceId(host), id)]);

// ---- Entries this learner reported: not shown to them again ----

export function readHiddenKeys(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : []);
  } catch {
    return new Set();
  }
}

export function hideKey(key: string) {
  const all = readHiddenKeys();
  all.add(key);
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...all].slice(-500)));
  } catch (error) {
    console.error("Could not save reported entries", error);
  }
}

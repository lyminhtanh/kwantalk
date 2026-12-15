import { uniqueTitle, type Lesson, type LessonStore } from "./lessons.ts";
import { isSystemAudioKey } from "./audio-key.ts";
export { isSystemAudioKey };
import { normalizeWorkerUrl } from "./speech/cloud.ts";

// Lesson feeds (ADR 0012): the app reads finished lessons from a JSON Feed 1.1 and the learner picks which to import.

export type FeedSentence = { en: string; vi: string; en_audio_key?: string; vi_audio_key?: string };
export type FeedItem = { id: string; title: string; url?: string; published: string; sentences: FeedSentence[] };
export type FeedSource = {
  id: string;
  name: string;
  url: string;
  token: string;
  etag?: string;
  lastModified?: string;
  lastSyncedAt?: string;
  items: FeedItem[];
};
export type SyncStatus = "updated" | "unchanged" | "unauthorized" | "offline" | "error";

const SOURCES_KEY = "kwankii.feeds.v1";
// Keys of every item ever imported, so deleting a lesson never brings its feed item back.
const IMPORTED_KEY = "kwankii.feeds.imported.v1";
const LINK_PREFIX = "#feed=";
const TIMEOUT_MS = 10_000;

export const importKey = (feedId: string, itemId: string) => `${feedId}|${itemId}`;
export const sourceIdFor = (url: string) => `feed:${new URL(url).host}`;

export function readSources(): FeedSource[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SOURCES_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is FeedSource => Boolean(value) && typeof value.id === "string" && typeof value.url === "string" && typeof value.token === "string" && Array.isArray(value.items));
  } catch (error) {
    console.error("Could not read feed sources", error);
    return [];
  }
}

export function writeSources(sources: FeedSource[]) {
  try {
    localStorage.setItem(SOURCES_KEY, JSON.stringify(sources));
  } catch (error) {
    console.error("Could not save feed sources", error);
  }
}

export function readImported(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(IMPORTED_KEY) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : []);
  } catch (error) {
    console.error("Could not read imported feed items", error);
    return new Set();
  }
}

export function addImported(keys: string[]) {
  const all = readImported();
  keys.forEach((key) => all.add(key));
  try {
    localStorage.setItem(IMPORTED_KEY, JSON.stringify([...all]));
  } catch (error) {
    console.error("Could not save imported feed items", error);
  }
}

/** Items the learner has not imported yet, by the saved set and by lessons that carry a source (they travel in backups). */
export function newItems(source: FeedSource, lessons: Lesson[], imported: Set<string>): FeedItem[] {
  const fromLessons = new Set(lessons.filter((lesson) => lesson.source).map((lesson) => importKey(lesson.source!.feed, lesson.source!.item)));
  return source.items.filter((item) => {
    const key = importKey(source.id, item.id);
    return !imported.has(key) && !fromLessons.has(key);
  });
}

const toBase64Url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (value: string) => new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0)));

/** The address and token travel in the URL fragment, which browsers never send to a server. */
export function makeFeedLink(origin: string, url: string, token: string): string {
  return `${origin}/settings${LINK_PREFIX}${toBase64Url(JSON.stringify({ u: url, t: token }))}`;
}

export function readFeedLink(hash: string): { url: string; token: string } | null {
  if (!hash.startsWith(LINK_PREFIX)) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(hash.slice(LINK_PREFIX.length))) as { u?: unknown; t?: unknown };
    if (typeof parsed.u !== "string" || typeof parsed.t !== "string" || !parsed.t) return null;
    const url = normalizeWorkerUrl(parsed.u);
    return url ? { url, token: parsed.t } : null;
  } catch {
    return null;
  }
}

function parseItems(body: unknown): FeedItem[] | null {
  const feed = body as { version?: unknown; items?: unknown } | null;
  if (!feed || typeof feed.version !== "string" || !feed.version.startsWith("https://jsonfeed.org/version/") || !Array.isArray(feed.items)) return null;
  const items: FeedItem[] = [];
  for (const raw of feed.items as Record<string, unknown>[]) {
    const sentences = (raw?._kwankii as { sentences?: unknown } | undefined)?.sentences;
    if (typeof raw?.id !== "string" || typeof raw.title !== "string" || !raw.title.trim() || !Array.isArray(sentences)) continue;
    const pairs = sentences.filter((pair): pair is FeedSentence => typeof pair?.en === "string" && pair.en.trim() !== "" && typeof pair?.vi === "string" && pair.vi.trim() !== "");
    if (!pairs.length) continue;
    items.push({
      id: raw.id,
      title: raw.title.trim(),
      url: typeof raw.url === "string" ? raw.url : undefined,
      published: typeof raw.date_published === "string" ? raw.date_published : "",
      sentences: pairs.map((pair) => ({
        en: pair.en.trim(),
        vi: pair.vi.trim(),
        ...(isSystemAudioKey(pair.en_audio_key, "en") ? { en_audio_key: pair.en_audio_key } : {}),
        ...(isSystemAudioKey(pair.vi_audio_key, "vi") ? { vi_audio_key: pair.vi_audio_key } : {}),
      })),
    });
  }
  return items;
}

/** Asks the feed for changes. Sends the saved ETag so an unchanged feed costs almost nothing. */
export async function syncSource(source: FeedSource, now = new Date()): Promise<{ status: SyncStatus; source: FeedSource }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return { status: "offline", source };
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${source.token}` };
    if (source.etag) headers["If-None-Match"] = source.etag;
    const response = await fetch(`${source.url}/feed`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status === 304) return { status: "unchanged", source: { ...source, lastSyncedAt: now.toISOString() } };
    if (response.status === 401) return { status: "unauthorized", source };
    if (!response.ok) return { status: "error", source };
    const items = parseItems(await response.json());
    if (!items) return { status: "error", source };
    return {
      status: "updated",
      source: { ...source, items, etag: response.headers.get("ETag") ?? undefined, lastModified: response.headers.get("Last-Modified") ?? undefined, lastSyncedAt: now.toISOString() },
    };
  } catch (error) {
    // A phone that cannot reach the network lands here. It is normal, so the cached items stay.
    console.error("Feed sync failed", error);
    return { status: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error", source };
  }
}

/** An ordinary lesson, plus a note of where it came from. */
export function itemToLesson(source: FeedSource, item: FeedItem, store: LessonStore, makeId: () => string = () => crypto.randomUUID()): Lesson {
  return {
    id: makeId(),
    title: uniqueTitle(item.title, store.lessons.map((lesson) => lesson.title)),
    createdAt: new Date().toISOString(),
    pairs: item.sentences.map((pair) => ({
      id: makeId(), english: pair.en, vietnamese: pair.vi, difficult: false,
      ...(isSystemAudioKey(pair.en_audio_key, "en") ? { enAudioKey: pair.en_audio_key } : {}),
      ...(isSystemAudioKey(pair.vi_audio_key, "vi") ? { viAudioKey: pair.vi_audio_key } : {}),
    })),
    currentIndex: 0,
    completed: false,
    source: { feed: source.id, item: item.id },
  };
}

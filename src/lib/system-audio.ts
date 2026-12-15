// System-feed pre-generated audio (ADR 0169, JP Tutor adr-0002): mp3 blobs for
// en/vi sentences live in the feed Worker's KV under `tts:<lang>:<sha256>`.
// Playback order is handled by callers; this module only fetches, caches by
// content key in the shared voice-cache, and prefetches a lesson on open.
// Every failure is silent: missing audio falls back to cloud/device voices.
import { isSystemAudioKey, parseSystemAudioKey } from "./audio-key.ts";
import type { FeedSource } from "./feeds";
import type { Lesson } from "./lessons";
import { getClip, hasVoiceStorage, putClip } from "./voice-cache.ts";

export { isSystemAudioKey, parseSystemAudioKey };

export type SystemAudioRef = { audioKey: string; feedId?: string };

/** Voice-cache key for a system blob. Content-addressed, so identical sentences share one clip. */
export const systemCacheKey = (audioKey: string): string => `system|${audioKey}`;

/** `GET /tts/<lang>/<hash>` on the feed Worker, authorized with the source's learner token. */
export function systemAudioPath(audioKey: string): string | null {
  const parsed = parseSystemAudioKey(audioKey);
  return parsed ? `/tts/${parsed.lang}/${parsed.hash}` : null;
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** Downloads one system blob. Never throws and never caches; returns undefined on any failure. */
export async function fetchSystemClip(source: Pick<FeedSource, "url" | "token">, audioKey: string, fetcher: Fetcher = fetch): Promise<Blob | undefined> {
  const path = systemAudioPath(audioKey);
  if (!path || !source.url || !source.token) return undefined;
  try {
    const response = await fetcher(`${source.url.replace(/\/+$/, "")}${path}`, { headers: { Authorization: `Bearer ${source.token}` } });
    if (!response.ok) return undefined;
    return await response.blob();
  } catch {
    return undefined;
  }
}

async function sourceForFeed(feedId: string | undefined): Promise<FeedSource | undefined> {
  if (!feedId) return undefined;
  try {
    // Dynamic (not static) so Node unit tests can load this module without the
    // extensionless imports feeds.ts uses for the Next bundler.
    const { readSources } = await import("./feeds.ts");
    return readSources().find((source) => source.id === feedId);
  } catch {
    return undefined;
  }
}

const inFlight = new Map<string, Promise<Blob | undefined>>();

/**
 * Cached system clip first; on a miss, downloads it from its feed source (when
 * the lesson carries one), stores it under its content key, and returns it.
 * Silent on every failure (offline, quota, missing source) — returns undefined.
 */
export async function getSystemClip(ref: SystemAudioRef): Promise<Blob | undefined> {
  const { audioKey } = ref;
  if (!parseSystemAudioKey(audioKey)) return undefined;
  const existing = inFlight.get(audioKey);
  if (existing) return existing;
  const promise = (async (): Promise<Blob | undefined> => {
    if (hasVoiceStorage()) {
      try {
        const cached = await getClip(systemCacheKey(audioKey));
        if (cached) return cached;
      } catch { /* fall through to network */ }
    }
    const source = await sourceForFeed(ref.feedId);
    if (!source) return undefined;
    const blob = await fetchSystemClip(source, audioKey);
    if (blob && hasVoiceStorage()) {
      try { await putClip(systemCacheKey(audioKey), blob); } catch { /* quota/unavailable: still play this once */ }
    }
    return blob;
  })();
  inFlight.set(audioKey, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(audioKey);
  }
}

/** Lazily downloads every system clip of a lesson into the cache (PO-A5: on open/first play, never on import). Silent per clip. */
export async function prefetchLessonSystemAudio(lesson: Pick<Lesson, "pairs" | "source">): Promise<void> {
  const keys = new Set<string>();
  for (const pair of lesson.pairs) {
    if (pair.enAudioKey) keys.add(pair.enAudioKey);
    if (pair.viAudioKey) keys.add(pair.viAudioKey);
  }
  for (const audioKey of keys) {
    try {
      await getSystemClip({ audioKey, feedId: lesson.source?.feed });
    } catch { /* silent: playback falls back to other voices */ }
  }
}

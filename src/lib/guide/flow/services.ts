import { entryOrigin, whyNotPublishable } from "../../community";
import {
  ApiError,
  alreadyImported,
  directoryUrl,
  fetchPublicLesson,
  hideKey,
  lessonFromPublic,
  markImported,
  publishReadiness,
  publishToWorker,
  readHiddenKeys,
  registerFeedWithRetry,
  reportEntry,
  savedWorkerUrl,
  searchDirectory,
  unpublishFromWorker,
} from "../../community-api";
import type { Lesson, LessonStore } from "../../lessons";
import { normalizeWorkerUrl, readCloudConfig, writeCloudConfig } from "../../speech/cloud";
import { type CommunityServices, PAGE_SIZE } from "./community-types";
import type { SetupServices, WorkerHealth } from "./types";

/** A new Worker can take a minute or two to answer, so the check tries again for about two minutes. */
const RETRY = { attempts: 24, delayMs: 5000, timeoutMs: 8000 };

declare global {
  interface Window {
    /** Lets a test shorten the waiting. Not used by the app. */
    __GUIDE_HEALTH_RETRY__?: Partial<typeof RETRY>;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 32 random bytes as URL-safe text. The browser makes it, so it never travels anywhere. */
export function makeAppKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function readHealth(base: string, key: string, timeoutMs: number): Promise<WorkerHealth | "retry"> {
  let response: Response;
  try {
    response = await fetch(`${base}/health`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return "retry";
  }
  if (response.status === 401) return { features: [], problem: "key" };
  if (response.status === 403) return { features: [], problem: "origin" };
  if (!response.ok) return "retry";
  try {
    const body = (await response.json()) as { features?: unknown; version?: unknown };
    const features = Array.isArray(body.features) ? body.features.filter((item): item is string => typeof item === "string") : [];
    return { features, version: typeof body.version === "number" ? body.version : undefined };
  } catch {
    return "retry";
  }
}

/** The real services for the setup flow: the cloud voice settings on this device, and the learner's Worker. */
export function browserSetupServices(): SetupServices {
  return {
    async ensureKey() {
      const config = readCloudConfig();
      if (!config.key) writeCloudConfig({ ...config, key: makeAppKey() });
    },
    async health(url, keyOverride) {
      const base = normalizeWorkerUrl(url);
      const key = keyOverride?.trim() || readCloudConfig().key;
      if (!base || !key) return null;
      const { attempts, delayMs, timeoutMs } = { ...RETRY, ...window.__GUIDE_HEALTH_RETRY__ };
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (!navigator.onLine) return null;
        const result = await readHealth(base, key, timeoutMs);
        if (result !== "retry") return result;
        if (attempt < attempts - 1) await sleep(delayMs);
      }
      return null;
    },
    async saveWorker(url, features, key) {
      const config = readCloudConfig();
      // Cloud voice turns on only when the learner asked for it; publishing alone does not need it.
      writeCloudConfig({ ...config, url: normalizeWorkerUrl(url), key: key?.trim() || config.key, enabled: features.includes("voice") ? true : config.enabled });
    },
  };
}

export const readAppKey = () => readCloudConfig().key;

/** What the community flow needs from the lesson library. */
export type LessonAccess = {
  getStore: () => LessonStore;
  setStore: (updater: (current: LessonStore) => LessonStore) => void;
  patchLesson: (lessonId: string, patch: (lesson: Lesson) => Lesson) => void;
};

/** The real services for finding, importing, publishing and reporting public lessons. */
export function browserCommunityServices(access: LessonAccess): CommunityServices {
  const find = (lessonId: string) => {
    const lesson = access.getStore().lessons.find((item) => item.id === lessonId);
    if (!lesson) throw new ApiError(404, "not_found");
    return lesson;
  };
  /** The Directory reads the Worker's feed itself, so a failure here only delays the listing; retries and a stored pending sync cover it. */
  const tellDirectory = async () => {
    try {
      return await registerFeedWithRetry(savedWorkerUrl());
    } catch (error) {
      console.error("Could not tell the Directory", error);
      return false;
    }
  };
  return {
    readiness: publishReadiness,
    directoryReady: () => Boolean(directoryUrl()),
    async publish(lessonId, meta) {
      const lesson = find(lessonId);
      if (whyNotPublishable(lesson)) throw new ApiError(0, "bad_lesson");
      await publishToWorker(lesson, meta);
      access.patchLesson(lessonId, (current) => ({ ...current, published: { at: new Date().toISOString() } }));
      return { title: lesson.title, registered: await tellDirectory() };
    },
    async unpublish(lessonId) {
      const lesson = find(lessonId);
      await unpublishFromWorker(lessonId);
      access.patchLesson(lessonId, (current) => {
        const next = { ...current };
        delete next.published;
        return next;
      });
      return { title: lesson.title, registered: await tellDirectory() };
    },
    async search(q, level, offset) {
      const found = await searchDirectory({ q, level, offset, limit: PAGE_SIZE });
      const hidden = readHiddenKeys();
      return { items: found.items.filter((item) => !hidden.has(item.key)), total: found.total };
    },
    async importEntry(entry) {
      if (alreadyImported(entry, access.getStore().lessons)) return "already";
      const { host } = entryOrigin(entry);
      const item = await fetchPublicLesson(entry);
      access.setStore((current) => ({ version: 1, lessons: [...current.lessons, lessonFromPublic(item, host, current)] }));
      markImported(host, item.id);
      return "added";
    },
    async report(key, reason, note) {
      await reportEntry(key, reason, note);
      hideKey(key);
    },
  };
}

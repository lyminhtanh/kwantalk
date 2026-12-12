import {
  DEFAULT_LANG_PAIR,
  LANGS,
  uniqueTitle,
  type LangPair,
  type LessonStore,
  type SentencePair,
} from "./lessons.ts";

/** One sentence handed to the core by an outside caller (ADR 0137). Times are milliseconds. */
export type ExternalSentence = {
  text: string;
  translation?: string;
  clip?: { startMs: number; endMs: number };
  /** Internal callers (import page) may carry the preview pair's id/difficulty through unchanged. */
  id?: string;
  difficult?: boolean;
};

export type CreateLessonFromPairsInput = {
  title?: string;
  sentences: ExternalSentence[];
  langPair?: LangPair;
  tags?: string[];
  origin?: { url?: string; type?: string };
};

/** Store access injected by the caller, so the core runs without React (ADR 0137). */
export type ExternalToolsPorts = {
  getStore: () => LessonStore;
  setStore: (updater: (current: LessonStore) => LessonStore) => void;
  makeId?: () => string;
  now?: () => string;
};

export type CreateLessonResult =
  | { ok: true; lessonId: string; sentenceCount: number; title: string }
  | { ok: false; error: string };

const LANG_CODES = new Set<string>(LANGS.map((lang) => lang.code));

function validClip(clip: ExternalSentence["clip"]): boolean {
  return (
    clip === undefined ||
    (typeof clip === "object" && clip !== null &&
      Number.isFinite(clip.startMs) && Number.isFinite(clip.endMs) &&
      clip.startMs >= 0 && clip.endMs >= clip.startMs)
  );
}

/**
 * Creates a lesson from externally supplied sentences (ADR 0137, PO-W1).
 * Validates the whole input first: on any error nothing is written.
 * AI normalisation happens outside; this core only records the result.
 */
export function createLessonFromPairs(input: CreateLessonFromPairsInput, ports: ExternalToolsPorts): CreateLessonResult {
  const makeId = ports.makeId ?? (() => crypto.randomUUID());
  const now = ports.now ?? (() => new Date().toISOString());
  const fail = (error: string): CreateLessonResult => ({ ok: false, error });

  if (!input || !Array.isArray(input.sentences) || input.sentences.length === 0) {
    return fail("sentences must be a non-empty list");
  }
  if (input.title !== undefined && typeof input.title !== "string") return fail("title must be a string");
  for (const sentence of input.sentences) {
    if (!sentence || typeof sentence.text !== "string" || sentence.text.trim() === "") {
      return fail("every sentence needs non-empty text");
    }
    if (sentence.translation !== undefined && typeof sentence.translation !== "string") {
      return fail("translation must be a string");
    }
    if (!validClip(sentence.clip)) return fail("clip must have finite startMs/endMs with startMs <= endMs");
    if (sentence.id !== undefined && (typeof sentence.id !== "string" || sentence.id === "")) {
      return fail("sentence id must be a non-empty string");
    }
    if (sentence.difficult !== undefined && typeof sentence.difficult !== "boolean") {
      return fail("difficult must be a boolean");
    }
  }
  const pairIds = input.sentences.map((sentence) => sentence.id).filter((id): id is string => id !== undefined);
  if (new Set(pairIds).size !== pairIds.length) return fail("duplicate sentence id");

  let langPair: LangPair | undefined;
  if (input.langPair !== undefined) {
    const { practice, meaning } = input.langPair;
    if (!LANG_CODES.has(practice) || !LANG_CODES.has(meaning) || practice === meaning) {
      return fail("langPair must name two different known languages");
    }
    langPair = { practice, meaning };
  }
  if (input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== "string"))) {
    return fail("tags must be strings");
  }
  let origin: CreateLessonFromPairsInput["origin"];
  if (input.origin !== undefined) {
    const { url, type } = input.origin;
    if ((url !== undefined && typeof url !== "string") || (type !== undefined && typeof type !== "string")) {
      return fail("origin url/type must be strings");
    }
    origin = { ...(url !== undefined ? { url } : {}), ...(type !== undefined ? { type } : {}) };
  }

  const current = ports.getStore();
  const lessonId = makeId();
  if (current.lessons.some((lesson) => lesson.id === lessonId)) return fail("lesson id already exists");

  const pairs: SentencePair[] = input.sentences.map((sentence) => ({
    id: sentence.id ?? makeId(),
    english: sentence.text.trim(),
    vietnamese: (sentence.translation ?? "").trim(),
    difficult: sentence.difficult ?? false,
    ...(sentence.clip ? { clip: { startMs: sentence.clip.startMs, endMs: sentence.clip.endMs } } : {}),
  }));
  if (new Set(pairs.map((pair) => pair.id)).size !== pairs.length) return fail("duplicate sentence id");

  const title = uniqueTitle(
    input.title?.trim() || pairs[0].english.slice(0, 48),
    current.lessons.map((lesson) => lesson.title),
  );

  ports.setStore((store) => ({
    ...store,
    lessons: [
      ...store.lessons,
      {
        id: lessonId,
        title,
        createdAt: now(),
        pairs,
        currentIndex: 0,
        completed: false,
        langPair: langPair ?? DEFAULT_LANG_PAIR,
        ...(input.tags ? { tags: [...input.tags] } : {}),
        ...(origin ? { origin } : {}),
      },
    ],
  }));
  return { ok: true, lessonId, sentenceCount: pairs.length, title };
}

// --- Resegment (ADR 0145, PO-W3 đợt 2). Speaker is PARKED: SentencePair has no speaker. ---

export type ResegmentSentence = {
  text: string;
  translation?: string;
  /** Seconds; converted to clip ms. Explicit times win over inherited source clips. */
  startSec?: number;
  endSec?: number;
  /** 1-based source sentence numbers this new sentence was merged/split from. */
  fromSentenceNumbers?: number[];
};

export type ResegmentInput = {
  lessonId: string;
  sentences: ResegmentSentence[];
  /** Save the current pairs as the one-level backup before overwriting. Default true. */
  preserveOriginalBackup?: boolean;
};

export type ResegmentResult =
  | { ok: true; lessonId: string; sentenceCount: number }
  | { ok: false; error: string };

const MAX_RESEGMENT_SENTENCES = 2000;
const MAX_SENTENCE_CHARS = 10000;
const MAX_TRANSLATION_CHARS = 10000;

function secToMs(sec: number): number {
  return Math.round(sec * 1000);
}

/**
 * Replaces a lesson's sentences wholesale (ADR 0145). The whole new list is
 * validated before any write, so a bad input leaves the store untouched.
 * When `preserveOriginalBackup` (default), the current pairs are saved to
 * the one-level `backupPairs` (overwriting any prior backup) with `backupAt`.
 * Clip/stats inheritance from `fromSentenceNumbers`: a new sentence keeps the
 * span of contiguous source clips when every source has a clip; stats come
 * from the first listed source. Explicit startSec/endSec override inherited clips.
 */
export function resegmentLessonSentences(ports: ExternalToolsPorts, input: ResegmentInput): ResegmentResult {
  const makeId = ports.makeId ?? (() => crypto.randomUUID());
  const now = ports.now ?? (() => new Date().toISOString());
  const fail = (error: string): ResegmentResult => ({ ok: false, error });

  if (!input || typeof input.lessonId !== "string" || input.lessonId === "") return fail("lessonId must be a non-empty string");
  if (!Array.isArray(input.sentences) || input.sentences.length === 0) return fail("sentences must be a non-empty list");
  if (input.sentences.length > MAX_RESEGMENT_SENTENCES) return fail(`too many sentences (max ${MAX_RESEGMENT_SENTENCES})`);
  if (input.preserveOriginalBackup !== undefined && typeof input.preserveOriginalBackup !== "boolean") {
    return fail("preserveOriginalBackup must be a boolean");
  }

  const lesson = ports.getStore().lessons.find((item) => item.id === input.lessonId);
  if (!lesson) return fail("lesson not found");

  const sources = lesson.pairs;
  const newPairs: SentencePair[] = [];

  for (const sentence of input.sentences) {
    if (!sentence || typeof sentence.text !== "string" || sentence.text.trim() === "") {
      return fail("every sentence needs non-empty text");
    }
    if (sentence.text.trim().length > MAX_SENTENCE_CHARS) return fail(`sentence text exceeds ${MAX_SENTENCE_CHARS} characters`);
    if (sentence.translation !== undefined && typeof sentence.translation !== "string") return fail("translation must be a string");
    if ((sentence.translation ?? "").trim().length > MAX_TRANSLATION_CHARS) return fail(`translation exceeds ${MAX_TRANSLATION_CHARS} characters`);
    for (const key of ["startSec", "endSec"] as const) {
      const value = sentence[key];
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) return fail(`${key} must be a finite number >= 0`);
    }
    if (sentence.startSec !== undefined && sentence.endSec !== undefined && sentence.endSec < sentence.startSec) {
      return fail("endSec must be >= startSec");
    }

    let sourcePairs: SentencePair[] = [];
    if (sentence.fromSentenceNumbers !== undefined) {
      const nums = sentence.fromSentenceNumbers;
      if (!Array.isArray(nums) || nums.length === 0 || nums.some((n) => !Number.isInteger(n) || n < 1 || n > sources.length)) {
        return fail("fromSentenceNumbers must be 1-based numbers within the lesson");
      }
      if (new Set(nums).size !== nums.length) return fail("duplicate fromSentenceNumbers");
      sourcePairs = nums.map((n) => sources[n - 1]);
    }

    // Clip: explicit seconds first, inherited span second.
    let clip: { startMs: number; endMs: number } | undefined;
    if (sentence.startSec !== undefined || sentence.endSec !== undefined) {
      const startMs = sentence.startSec !== undefined ? secToMs(sentence.startSec) : sourcePairs[0]?.clip?.startMs;
      const endMs = sentence.endSec !== undefined ? secToMs(sentence.endSec) : sourcePairs[sourcePairs.length - 1]?.clip?.endMs;
      if (startMs === undefined || endMs === undefined) return fail("startSec/endSec need an inherited clip bound for the missing end");
      if (endMs < startMs) return fail("endSec must be >= startSec");
      clip = { startMs, endMs };
    } else if (
      sourcePairs.length > 0 &&
      sourcePairs.every((pair) => pair.clip) &&
      sentence.fromSentenceNumbers!.every((n, i, arr) => i === 0 || n === arr[i - 1] + 1)
    ) {
      clip = {
        startMs: sourcePairs[0].clip!.startMs,
        endMs: sourcePairs[sourcePairs.length - 1].clip!.endMs,
      };
    }

    const first = sourcePairs[0];
    newPairs.push({
      id: makeId(),
      english: sentence.text.trim(),
      vietnamese: (sentence.translation ?? "").trim(),
      difficult: false,
      ...(clip ? { clip } : {}),
      ...(first?.stats ? { stats: { ...first.stats } } : {}),
    });
  }
  if (new Set(newPairs.map((pair) => pair.id)).size !== newPairs.length) return fail("duplicate sentence id");

  const preserve = input.preserveOriginalBackup ?? true;
  const backupAt = preserve ? now() : undefined;
  const previousPairs = sources;

  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== input.lessonId
        ? item
        : {
            ...item,
            pairs: newPairs,
            currentIndex: Math.min(Math.max(0, item.currentIndex), newPairs.length - 1),
            completed: false,
            ...(preserve
              ? { backupPairs: previousPairs.map((pair) => ({ ...pair })), backupAt }
              : {}),
          },
    ),
  }));
  return { ok: true, lessonId: input.lessonId, sentenceCount: newPairs.length };
}

/**
 * Swaps the current pairs with the one-level backup (ADR 0145): restoring
 * again returns to the pre-restore pairs. Not registered as WebMCP in đợt 2.
 */
export function restoreLessonBackup(ports: ExternalToolsPorts, lessonId: string): ResegmentResult {
  const fail = (error: string): ResegmentResult => ({ ok: false, error });
  if (typeof lessonId !== "string" || lessonId === "") return fail("lessonId must be a non-empty string");
  const lesson = ports.getStore().lessons.find((item) => item.id === lessonId);
  if (!lesson) return fail("lesson not found");
  if (!lesson.backupPairs || lesson.backupPairs.length === 0) return fail("no backup to restore");

  const currentPairs = lesson.pairs;
  const restored = lesson.backupPairs;
  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== lessonId
        ? item
        : {
            ...item,
            pairs: restored,
            backupPairs: currentPairs,
            currentIndex: Math.min(Math.max(0, item.currentIndex), restored.length - 1),
            completed: false,
          },
    ),
  }));
  return { ok: true, lessonId, sentenceCount: restored.length };
}

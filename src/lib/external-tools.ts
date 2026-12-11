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

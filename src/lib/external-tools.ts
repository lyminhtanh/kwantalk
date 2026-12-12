import {
  DEFAULT_LANG_PAIR,
  LANGS,
  MAX_NOTE_CHARS,
  uniqueTitle,
  type LangPair,
  type LessonStore,
  type SentencePair,
} from "./lessons.ts";
import { stripFillersAndStutters } from "./refine-core.ts";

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

// --- Enrich translations (ADR 0146, PO-W2 đợt 3). ---

export type EnrichUpdate = {
  /** 1-based sentence number in the lesson; mapped to pair.id in the core. */
  sentenceNumber: number;
  /** New translation text; required, non-empty. */
  translation: string;
  /** Optional note stored on the pair; max MAX_NOTE_CHARS (240) characters. */
  note?: string;
};

export type EnrichLessonTranslationsInput = {
  lessonId: string;
  /** Hint for the calling AI only (which language to translate into); never stored. */
  translationLang?: string;
  updates: EnrichUpdate[];
};

export type EnrichLessonTranslationsResult =
  | { ok: true; lessonId: string; sentenceCount: number }
  | { ok: false; error: string };

/**
 * Replaces the translation (and optional note) of selected sentences (ADR 0146, PO-W2).
 * `sentenceNumber` is 1-based and is mapped to the pair's internal id here in the core.
 * Only `vietnamese` (plus `note` when given) of the targeted pairs changes; id, english,
 * clip, stats and every other field are preserved. The whole update list is validated
 * before any write, so an invalid update writes nothing (no partial writes).
 * `styleHint` is deliberately NOT in this stored schema: it is only wording for the
 * calling AI, to be described in the WebMCP adapter's tool description in đợt 5.
 */
export function enrichLessonTranslations(ports: ExternalToolsPorts, input: EnrichLessonTranslationsInput): EnrichLessonTranslationsResult {
  const fail = (error: string): EnrichLessonTranslationsResult => ({ ok: false, error });

  if (!input || typeof input.lessonId !== "string" || input.lessonId === "") return fail("lessonId must be a non-empty string");
  if (input.translationLang !== undefined && typeof input.translationLang !== "string") return fail("translationLang must be a string");
  if (!Array.isArray(input.updates) || input.updates.length === 0) return fail("updates must be a non-empty list");

  const lesson = ports.getStore().lessons.find((item) => item.id === input.lessonId);
  if (!lesson) return fail("lesson not found");

  const seen = new Set<number>();
  for (const update of input.updates) {
    if (!update || !Number.isInteger(update.sentenceNumber) || update.sentenceNumber < 1 || update.sentenceNumber > lesson.pairs.length) {
      return fail("sentenceNumber must be a 1-based number within the lesson");
    }
    if (seen.has(update.sentenceNumber)) return fail("duplicate sentenceNumber");
    seen.add(update.sentenceNumber);
    if (typeof update.translation !== "string" || update.translation.trim() === "") {
      return fail("every update needs non-empty translation");
    }
    if (update.translation.trim().length > MAX_TRANSLATION_CHARS) return fail(`translation exceeds ${MAX_TRANSLATION_CHARS} characters`);
    if (update.note !== undefined && (typeof update.note !== "string" || update.note.length > MAX_NOTE_CHARS)) {
      return fail(`note must be a string of at most ${MAX_NOTE_CHARS} characters`);
    }
  }

  // Map each 1-based sentenceNumber to the pair's internal id inside the core.
  const updateByPairId = new Map<string, EnrichUpdate>();
  for (const update of input.updates) updateByPairId.set(lesson.pairs[update.sentenceNumber - 1].id, update);

  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== input.lessonId
        ? item
        : {
            ...item,
            pairs: item.pairs.map((pair) => {
              const update = updateByPairId.get(pair.id);
              if (!update) return pair;
              return {
                ...pair,
                vietnamese: update.translation.trim(),
                ...(update.note !== undefined ? { note: update.note.trim() } : {}),
              };
            }),
          },
    ),
  }));
  return { ok: true, lessonId: input.lessonId, sentenceCount: lesson.pairs.length };
}

// --- Clean repetitions / speech (ADR 0147, PO-W4 đợt 4). ---

export type CleanSentence = {
  /** 1-based sentence number in the lesson; mapped to pair.id in the core. */
  sentenceNumber: number;
  /** AI-proposed cleaned text; required, non-empty. The core never cleans text itself. */
  cleanedText: string;
  translation?: string;
  /** Pattern names the AI reports removed; stored in the note only if they fit, no new field. */
  removedPatterns?: string[];
};

export type CleanLessonRepetitionsInput = {
  lessonId: string;
  /** Passed through for the future AI adapter only; the core does not clean by it. */
  aggressiveness?: "light" | "standard";
  /** Keep the pre-clean original in the pair's note when a sentence actually changes. Default true. */
  keepRawTextInNote?: boolean;
  cleanedSentences: CleanSentence[];
};

export type CleanLessonRepetitionsResult =
  | { ok: true; lessonId: string; sentenceCount: number }
  | { ok: false; error: string };

/** Crude length sanity bounds for an AI proposal, relative to the existing filler stripper. */
const MAX_CLEAN_GROWTH_RATIO = 1.5;
const MAX_CLEAN_GROWTH_SLACK = 20;
const MIN_CLEAN_KEEP_RATIO = 0.5;

function buildCleanNote(pair: SentencePair, cleaned: string, update: CleanSentence): string | undefined {
  if (cleaned === pair.english.trim()) return pair.note;
  const patterns = (update.removedPatterns ?? []).filter((p) => p.trim() !== "");
  const withPatterns = patterns.length > 0 ? `Raw: ${pair.english.trim()} | removed: ${patterns.join(", ")}` : `Raw: ${pair.english.trim()}`;
  const candidate = withPatterns.length <= MAX_NOTE_CHARS ? withPatterns : `Raw: ${pair.english.trim()}`;
  const truncated = candidate.slice(0, MAX_NOTE_CHARS);
  // Preserve a prior note only if it still fits alongside the raw text.
  if (pair.note) {
    const combined = `${truncated} | ${pair.note}`;
    return combined.length <= MAX_NOTE_CHARS ? combined : truncated;
  }
  return truncated;
}

/**
 * Records AI-proposed cleaned sentences (ADR 0147, PO-W4). `aggressiveness` is
 * only a pass-through hint for the future AI adapter: this core never runs a
 * model or cleans text by regex — it only writes the proposal (after a crude
 * length sanity check against `stripFillersAndStutters`, the existing local
 * filler stripper). Only `english` (plus `vietnamese` when a translation is
 * given) of targeted pairs changes; id, clip, stats and unlisted sentences
 * are untouched. When `keepRawTextInNote` (default) and the text really
 * changes, the original is kept in `note`, truncated to MAX_NOTE_CHARS
 * (240) — the limit is NOT raised; `removedPatterns` rides in the note only
 * when it fits whole, otherwise it is dropped. The whole list is validated
 * before any write, so a bad entry writes nothing.
 */
export function cleanLessonRepetitions(ports: ExternalToolsPorts, input: CleanLessonRepetitionsInput): CleanLessonRepetitionsResult {
  const fail = (error: string): CleanLessonRepetitionsResult => ({ ok: false, error });

  if (!input || typeof input.lessonId !== "string" || input.lessonId === "") return fail("lessonId must be a non-empty string");
  if (input.aggressiveness !== undefined && input.aggressiveness !== "light" && input.aggressiveness !== "standard") {
    return fail("aggressiveness must be 'light' or 'standard'");
  }
  if (input.keepRawTextInNote !== undefined && typeof input.keepRawTextInNote !== "boolean") return fail("keepRawTextInNote must be a boolean");
  if (!Array.isArray(input.cleanedSentences) || input.cleanedSentences.length === 0) return fail("cleanedSentences must be a non-empty list");

  const lesson = ports.getStore().lessons.find((item) => item.id === input.lessonId);
  if (!lesson) return fail("lesson not found");

  const seen = new Set<number>();
  for (const update of input.cleanedSentences) {
    if (!update || !Number.isInteger(update.sentenceNumber) || update.sentenceNumber < 1 || update.sentenceNumber > lesson.pairs.length) {
      return fail("sentenceNumber must be a 1-based number within the lesson");
    }
    if (seen.has(update.sentenceNumber)) return fail("duplicate sentenceNumber");
    seen.add(update.sentenceNumber);
    if (typeof update.cleanedText !== "string" || update.cleanedText.trim() === "") return fail("every cleaned sentence needs non-empty cleanedText");
    const cleaned = update.cleanedText.trim();
    if (cleaned.length > MAX_SENTENCE_CHARS) return fail(`cleanedText exceeds ${MAX_SENTENCE_CHARS} characters`);
    if (update.translation !== undefined && typeof update.translation !== "string") return fail("translation must be a string");
    if ((update.translation ?? "").trim().length > MAX_TRANSLATION_CHARS) return fail(`translation exceeds ${MAX_TRANSLATION_CHARS} characters`);
    if (update.removedPatterns !== undefined && (!Array.isArray(update.removedPatterns) || update.removedPatterns.some((p) => typeof p !== "string"))) {
      return fail("removedPatterns must be a list of strings");
    }
    // Crude sanity only (no new cleaning algorithm): cleaned must not balloon
    // past the original, nor drop far more than the existing filler stripper would.
    const original = lesson.pairs[update.sentenceNumber - 1].english.trim();
    if (cleaned.length > original.length * MAX_CLEAN_GROWTH_RATIO + MAX_CLEAN_GROWTH_SLACK) {
      return fail("cleanedText is implausibly longer than the original text");
    }
    const strippedLen = stripFillersAndStutters(original).length;
    if (strippedLen > 0 && cleaned.length < strippedLen * MIN_CLEAN_KEEP_RATIO) {
      return fail("cleanedText drops implausibly much content");
    }
  }

  const keepRaw = input.keepRawTextInNote ?? true;
  const updateByPairId = new Map<string, CleanSentence>();
  for (const update of input.cleanedSentences) updateByPairId.set(lesson.pairs[update.sentenceNumber - 1].id, update);

  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== input.lessonId
        ? item
        : {
            ...item,
            pairs: item.pairs.map((pair) => {
              const update = updateByPairId.get(pair.id);
              if (!update) return pair;
              const cleaned = update.cleanedText.trim();
              const note = keepRaw ? buildCleanNote(pair, cleaned, update) : pair.note;
              return {
                ...pair,
                english: cleaned,
                ...(update.translation !== undefined ? { vietnamese: update.translation.trim() } : {}),
                ...(note !== undefined ? { note } : {}),
              };
            }),
          },
    ),
  }));
  return { ok: true, lessonId: input.lessonId, sentenceCount: lesson.pairs.length };
}

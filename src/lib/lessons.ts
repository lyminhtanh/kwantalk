import { nextReview, type Review } from "./review.ts";

export type SentencePair = {
  id: string;
  english: string;
  vietnamese: string;
  difficult: boolean;
  /** Approximate part of the lesson's recording that matches this sentence. */
  clip?: { startMs: number; endMs: number };
  /** Speaking check results: how many tries, the best and the latest match score (0 to 1). */
  stats?: { attempts: number; best: number; last: number };
  attempts?: { id: string; at: string; score: number; count?: number; best?: number }[];
  /** Review schedule (ADR 0011). */
  review?: Review;
};

export type Lesson = {
  id: string;
  title: string;
  createdAt: string;
  pairs: SentencePair[];
  currentIndex: number;
  completed: boolean;
  /** Where an imported lesson came from, so it is not imported twice (ADR 0012). */
  source?: { feed: string; item: string };
  /** Set while the lesson is published to the learner's own Worker (ADR 0014). It is kept in backups. */
  published?: { at: string };
  sample?: boolean;
};

export type LessonStore = { version: 1; lessons: Lesson[] };

export const STORAGE_KEY = "pimsleur.custom-lessons.v1";
export const emptyStore: LessonStore = { version: 1, lessons: [] };

export type ParseResult = { pairs: SentencePair[]; errors: string[] };

export function parseLines(input: string, makeId: () => string = () => crypto.randomUUID()): ParseResult {
  const pairs: SentencePair[] = [];
  const errors: string[] = [];
  input.split(/\r?\n/).forEach((line, index) => {
    const value = line.trim();
    if (!value) return;
    const separators = value.split("|").length - 1;
    if (separators > 1) {
      errors.push(`Dòng ${index + 1}: chỉ dùng một dấu |.`);
      return;
    }
    const [english, vietnamese] = separators === 1 ? value.split("|").map((part) => part.trim()) : [value, ""];
    if (!english) {
      errors.push(`Dòng ${index + 1}: cần có câu tiếng Anh.`);
      return;
    }
    pairs.push({ id: makeId(), english, vietnamese, difficult: false });
  });
  return { pairs, errors };
}

/** Returns the title unchanged, or with " (n)" appended so it is unique. */
export function uniqueTitle(title: string, existing: string[]): string {
  const taken = new Set(existing.map((item) => item.trim().toLocaleLowerCase()));
  const base = title.trim();
  if (!taken.has(base.toLocaleLowerCase())) return base;
  let suffix = 2;
  while (taken.has(`${base} (${suffix})`.toLocaleLowerCase())) suffix += 1;
  return `${base} (${suffix})`;
}

function isPair(value: unknown): value is SentencePair {
  if (!value || typeof value !== "object") return false;
  const pair = value as Partial<SentencePair>;
  return (
    typeof pair.id === "string" && pair.id !== "" &&
    typeof pair.english === "string" && pair.english.trim() !== "" &&
    typeof pair.vietnamese === "string" &&
    typeof pair.difficult === "boolean" &&
    (pair.clip === undefined || (typeof pair.clip === "object" && pair.clip !== null && Number.isFinite(pair.clip.startMs) && Number.isFinite(pair.clip.endMs))) &&
    (pair.stats === undefined || (typeof pair.stats === "object" && pair.stats !== null && Number.isFinite(pair.stats.attempts) && Number.isFinite(pair.stats.best) && Number.isFinite(pair.stats.last))) &&
    (pair.attempts === undefined || (Array.isArray(pair.attempts) && pair.attempts.every((attempt) =>
      typeof attempt.id === "string" && attempt.id !== "" && typeof attempt.at === "string"
      && Number.isFinite(Date.parse(attempt.at)) && Number.isFinite(attempt.score) && attempt.score >= 0 && attempt.score <= 1
      && (attempt.count === undefined || (Number.isInteger(attempt.count) && attempt.count > 0))
      && (attempt.best === undefined || (Number.isFinite(attempt.best) && attempt.best >= 0 && attempt.best <= 1))))) &&
    (pair.review === undefined || (typeof pair.review === "object" && pair.review !== null && Number.isInteger(pair.review.step) && Number.isFinite(pair.review.due)))
  );
}

function isLesson(value: unknown): value is Lesson {
  if (!value || typeof value !== "object") return false;
  const lesson = value as Partial<Lesson>;
  return (
    typeof lesson.id === "string" && lesson.id !== "" &&
    typeof lesson.title === "string" && lesson.title.trim() !== "" &&
    typeof lesson.createdAt === "string" &&
    typeof lesson.completed === "boolean" &&
    Array.isArray(lesson.pairs) && lesson.pairs.every(isPair) &&
    Number.isInteger(lesson.currentIndex) &&
    (lesson.currentIndex as number) >= 0 &&
    (lesson.currentIndex as number) <= Math.max(0, lesson.pairs.length - 1) &&
    (lesson.source === undefined || (typeof lesson.source === "object" && lesson.source !== null && typeof lesson.source.feed === "string" && typeof lesson.source.item === "string")) &&
    (lesson.published === undefined || (typeof lesson.published === "object" && lesson.published !== null && typeof lesson.published.at === "string")) &&
    (lesson.sample === undefined || typeof lesson.sample === "boolean")
  );
}

export function isLessonStore(value: unknown): value is LessonStore {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<LessonStore>;
  if (data.version !== 1 || !Array.isArray(data.lessons) || !data.lessons.every(isLesson)) return false;
  const ids = new Set<string>();
  for (const lesson of data.lessons) {
    if (ids.has(lesson.id)) return false;
    ids.add(lesson.id);
  }
  return true;
}

/** Adds imported lessons; any ID or title collision keeps both with a new ID and title. */
/** Like mergeImport, but also says which id each imported lesson ended up with (by position in `imported.lessons`). */
export function mergeImportWithIds(current: LessonStore, imported: LessonStore, makeId: () => string = () => crypto.randomUUID()): { store: LessonStore; newIds: string[] } {
  const ids = new Set(current.lessons.map((lesson) => lesson.id));
  const titles = current.lessons.map((lesson) => lesson.title);
  const added: Lesson[] = [];
  for (const lesson of imported.lessons) {
    const titleTaken = titles.some((title) => title.trim().toLocaleLowerCase() === lesson.title.trim().toLocaleLowerCase());
    const next = { ...lesson };
    if (ids.has(lesson.id)) {
      next.id = makeId();
      // The public copy is under the old id, so the new lesson is not the published one.
      delete next.published;
    }
    if (titleTaken) next.title = uniqueTitle(lesson.title, titles);
    ids.add(next.id);
    titles.push(next.title);
    added.push(next);
  }
  return { store: { version: 1, lessons: [...current.lessons, ...added] }, newIds: added.map((lesson) => lesson.id) };
}

export function mergeImport(current: LessonStore, imported: LessonStore, makeId: () => string = () => crypto.randomUUID()): LessonStore {
  return mergeImportWithIds(current, imported, makeId).store;
}

export const PAUSE_PRESETS = [0.7, 1.1, 1.8] as const;
export type PausePreset = (typeof PAUSE_PRESETS)[number];

export function snapPauseScale(scale: number): PausePreset {
  if (!Number.isFinite(scale)) return 1.1;
  if (scale <= 0.9) return 0.7;
  if (scale <= 1.45) return 1.1;
  return 1.8;
}

export const SAMPLE_LESSON_ID = "kwankii-sample-v1";

export function buildSampleLesson(makeId: () => string = () => crypto.randomUUID(), createdAt: string = new Date().toISOString()): Lesson {
  const pairs: Array<[string, string]> = [
    ["I would like a cup of coffee.", "Tôi muốn một tách cà phê."],
    ["Could I see the menu, please?", "Cho tôi xem thực đơn với?"],
    ["How much is this?", "Cái này bao nhiêu tiền?"],
    ["Thank you very much.", "Cảm ơn bạn rất nhiều."],
  ];
  return {
    id: SAMPLE_LESSON_ID,
    title: "Bài mẫu",
    createdAt,
    pairs: pairs.map(([english, vietnamese]) => ({ id: makeId(), english, vietnamese, difficult: false })),
    currentIndex: 0,
    completed: false,
    sample: true,
  };
}

export function pauseMs(english: string, scale: number): number {
  const words = english.trim().split(/\s+/).filter(Boolean).length;
  return Math.round((1800 + words * 500) * scale);
}

export type PracticeOrder = "vi-first" | "en-first";

export type PlayStep = { text: string; lang: "vi-VN" | "en-US"; pairIndex: number; pauseAfterMs: number; kind: "prompt" | "model" | "reveal"; listen: boolean };

const revealStep = (pairIndex: number): PlayStep => ({ text: "", lang: "en-US", pairIndex, pauseAfterMs: 0, kind: "reveal", listen: false });

export function stepsForPair(pair: SentencePair, pairIndex: number, scale: number, order: PracticeOrder, speakVi: boolean): PlayStep[] {
  const longPause = pauseMs(pair.english, scale);
  const shortPause = Math.round(600 * scale);
  if (order === "en-first") {
    const steps: PlayStep[] = [
      { text: pair.english, lang: "en-US", pairIndex, pauseAfterMs: longPause, kind: "prompt", listen: true },
      revealStep(pairIndex),
    ];
    if (speakVi && pair.vietnamese.trim()) {
      steps.push({ text: pair.vietnamese, lang: "vi-VN", pairIndex, pauseAfterMs: shortPause, kind: "model", listen: false });
    }
    return steps;
  }
  const steps: PlayStep[] = [];
  if (pair.vietnamese.trim()) {
    steps.push({ text: pair.vietnamese, lang: "vi-VN", pairIndex, pauseAfterMs: longPause, kind: "prompt", listen: true });
    steps.push({ text: pair.english, lang: "en-US", pairIndex, pauseAfterMs: shortPause, kind: "model", listen: false });
  } else {
    steps.push({ text: pair.english, lang: "en-US", pairIndex, pauseAfterMs: longPause, kind: "model", listen: true });
  }
  steps.push({ text: pair.english, lang: "en-US", pairIndex, pauseAfterMs: shortPause, kind: "model", listen: false });
  steps.push(revealStep(pairIndex));
  return steps;
}

/** One heard answer: updates the speaking stats. */
export function withAttempt(pair: SentencePair, score: number): SentencePair {
  const before = pair.stats ?? { attempts: 0, best: 0, last: 0 };
  const now = new Date();
  const attempts = [...(pair.attempts ?? [])];
  if (!attempts.length && before.attempts > 0) {
    attempts.push({
      id: `legacy:${pair.id}`,
      at: new Date(now.getTime() - 1).toISOString(),
      score: before.last,
      count: before.attempts,
      best: before.best,
    });
  }
  attempts.push({ id: crypto.randomUUID(), at: now.toISOString(), score });
  return { ...pair, attempts, stats: { attempts: before.attempts + 1, best: Math.max(before.best, score), last: score } };
}

export function withReviewResult(pair: SentencePair, correct: boolean, now: number): SentencePair {
  return { ...pair, review: nextReview(pair.review, correct, now) };
}

// Review schedule (ADR 0025): six intervals from 10 minutes to 25 days. Pure functions: `now` is always passed in, so they are easy to test.

export const REVIEW_INTERVALS_MS = [10 * 60_000, 60 * 60_000, 5 * 60 * 60_000, 24 * 60 * 60_000, 5 * 24 * 60 * 60_000, 25 * 24 * 60 * 60_000] as const;
export const MAX_REVIEW_STEP = REVIEW_INTERVALS_MS.length - 1;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const LOW_SCORE = 0.9;
export const SESSION_SIZE = 10;
// ADR 0090: the learner picks 5/10/20 sentences per session; 10 stays the default.
export const SESSION_SIZES = [5, 10, 20] as const;
export type SessionSize = (typeof SESSION_SIZES)[number];
export const normalizeSessionSize = (value: unknown): SessionSize =>
  SESSION_SIZES.includes(value as SessionSize) ? (value as SessionSize) : SESSION_SIZE;

/** `step` indexes REVIEW_INTERVALS_MS; `due` is when the sentence should next be reviewed (ms since epoch). */
export type Review = { step: number; due: number };
type ReviewablePair = { id: string; difficult: boolean; stats?: { last: number }; review?: Review };
type ReviewableLesson<P extends ReviewablePair> = { id: string; pairs: P[] };

/** Ổn moves the next review one interval further away; Chưa ổn steps back at most two intervals (ADR 0104). */
export function nextReview(previous: Review | undefined, correct: boolean, now: number): Review {
  const step = correct ? Math.min((previous?.step ?? 0) + 1, MAX_REVIEW_STEP) : Math.max(0, (previous?.step ?? 0) - 2);
  return { step, due: now + REVIEW_INTERVALS_MS[step] };
}

/** Due by the schedule, or flagged (difficult or a low last score) and not scheduled yet. */
export function needsReview(pair: ReviewablePair, now: number): boolean {
  if (pair.review) return pair.review.due <= now;
  return pair.difficult || (pair.stats !== undefined && pair.stats.last < LOW_SCORE);
}

export type QueueItem<P extends ReviewablePair> = { lessonId: string; pair: P; index: number };

/** Unscheduled sentences first, in lesson order, then scheduled ones that have waited longest. */
export function reviewQueue<P extends ReviewablePair>(lessons: ReviewableLesson<P>[], now: number): QueueItem<P>[] {
  const items = lessons.flatMap((lesson) => lesson.pairs.map((pair, index) => ({ lessonId: lesson.id, pair, index })));
  return items
    .map((item, order) => ({ item, order }))
    .filter(({ item }) => needsReview(item.pair, now))
    .sort((a, b) => (a.item.pair.review?.due ?? -Infinity) - (b.item.pair.review?.due ?? -Infinity) || a.order - b.order)
    .map(({ item }) => item);
}

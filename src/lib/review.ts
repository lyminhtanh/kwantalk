// Leitner review schedule (ADR 0011). Pure functions: `now` is always passed in, so they are easy to test.

export const INTERVAL_DAYS = [1, 3, 7, 14] as const;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const LOW_SCORE = 0.9;
export const SESSION_SIZE = 10;

/** `step` indexes INTERVAL_DAYS; `due` is when the sentence should next be reviewed (ms since epoch). */
export type Review = { step: number; due: number };
type ReviewablePair = { id: string; difficult: boolean; stats?: { last: number }; review?: Review };
type ReviewableLesson<P extends ReviewablePair> = { id: string; pairs: P[] };

/** A correct answer moves the next review further away; a wrong one brings it back to one day. */
export function nextReview(previous: Review | undefined, correct: boolean, now: number): Review {
  const step = !correct ? 0 : previous ? Math.min(previous.step + 1, INTERVAL_DAYS.length - 1) : 0;
  return { step, due: now + INTERVAL_DAYS[step] * DAY_MS };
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

/** Marking a sentence difficult clears its schedule so it comes back at once. */
export function withDifficult<P extends ReviewablePair>(pair: P, difficult: boolean): P {
  return difficult ? { ...pair, difficult, review: undefined } : { ...pair, difficult };
}

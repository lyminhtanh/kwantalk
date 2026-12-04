import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY_MS, needsReview, nextReview, reviewQueue, withDifficult } from "./review.ts";

const now = Date.UTC(2026, 11, 4);

test("correct answers walk 1, 3, 7, 14 days and stay at 14", () => {
  let review;
  const gaps = [];
  for (let round = 0; round < 6; round += 1) {
    review = nextReview(review, true, now);
    gaps.push((review.due - now) / DAY_MS);
  }
  assert.deepEqual(gaps, [1, 3, 7, 14, 14, 14]);
});

test("a wrong answer goes back to one day from any step", () => {
  const far = { step: 3, due: now + 14 * DAY_MS };
  assert.deepEqual(nextReview(far, false, now), { step: 0, due: now + DAY_MS });
  assert.deepEqual(nextReview(undefined, false, now), { step: 0, due: now + DAY_MS });
  // and the next correct answer moves on to three days
  assert.equal((nextReview(nextReview(far, false, now), true, now).due - now) / DAY_MS, 3);
});

test("the queue holds due sentences and flagged ones without a schedule", () => {
  const pair = (id, extra = {}) => ({ id, difficult: false, ...extra });
  assert.equal(needsReview(pair("plain"), now), false);
  assert.equal(needsReview(pair("hard", { difficult: true }), now), true);
  assert.equal(needsReview(pair("low", { stats: { last: 0.5 } }), now), true);
  assert.equal(needsReview(pair("good", { stats: { last: 1 } }), now), false);
  assert.equal(needsReview(pair("later", { difficult: true, review: { step: 0, due: now + 1 } }), now), false);
  assert.equal(needsReview(pair("due", { review: { step: 2, due: now } }), now), true);
});

test("queue order: unscheduled in lesson order first, then the longest waiting", () => {
  const lessons = [
    { id: "a", pairs: [{ id: "a1", difficult: false, review: { step: 1, due: now - 5 } }, { id: "a2", difficult: true }] },
    { id: "b", pairs: [{ id: "b1", difficult: false, review: { step: 0, due: now - 50 } }, { id: "b2", difficult: false, stats: { last: 0.2 } }, { id: "b3", difficult: false }] },
  ];
  assert.deepEqual(reviewQueue(lessons, now).map((item) => item.pair.id), ["a2", "b2", "b1", "a1"]);
  assert.deepEqual(reviewQueue(lessons, now).find((item) => item.pair.id === "b2"), { lessonId: "b", pair: lessons[1].pairs[1], index: 1 });
});

test("marking difficult clears the schedule, unmarking keeps it", () => {
  const scheduled = { id: "x", difficult: false, review: { step: 2, due: now + 7 * DAY_MS } };
  assert.equal(withDifficult(scheduled, true).review, undefined);
  assert.deepEqual(withDifficult({ ...scheduled, difficult: true }, false).review, scheduled.review);
});

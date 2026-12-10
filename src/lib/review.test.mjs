import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY_MS, REVIEW_INTERVALS_MS, needsReview, nextReview, reviewQueue } from "./review.ts";
import { t } from "./i18n.ts";

const now = Date.UTC(2026, 11, 4);

test("correct answers walk 1 hour, 5 hours, 1, 5, 25 days and stay at 25", () => {
  let review;
  const gaps = [];
  for (let round = 0; round < 7; round += 1) {
    review = nextReview(review, true, now);
    gaps.push((review.due - now) / 60_000);
  }
  assert.deepEqual(gaps, [60, 300, 1440, 7200, 36000, 36000, 36000]);
});

test("a wrong answer steps back at most two intervals, floored at step 0 (ADR 0106)", () => {
  assert.deepEqual(nextReview({ step: 5, due: now + 25 * DAY_MS }, false, now), { step: 3, due: now + DAY_MS });
  assert.deepEqual(nextReview({ step: 1, due: now + 3_600_000 }, false, now), { step: 0, due: now + 600_000 });
  assert.deepEqual(nextReview({ step: 0, due: now + 600_000 }, false, now), { step: 0, due: now + 600_000 });
  assert.deepEqual(nextReview(undefined, false, now), { step: 0, due: now + 600_000 });
});

test("a correct answer stays put at the top step (25 days)", () => {
  const far = { step: 5, due: now + 25 * DAY_MS };
  assert.deepEqual(nextReview(far, true, now), { step: 5, due: now + 25 * DAY_MS });
});

test("practice hint and schedule ladder name the real intervals (ADR 0062)", () => {
  const fmt = (ms, lang) => {
    if (ms % DAY_MS === 0) return `${ms / DAY_MS} ${lang === "vi" ? "ngày" : ms === DAY_MS ? "day" : "days"}`;
    if (ms % 3_600_000 === 0) return `${ms / 3_600_000} ${lang === "vi" ? "giờ" : ms === 3_600_000 ? "hour" : "hours"}`;
    return `${ms / 60_000} ${lang === "vi" ? "phút" : "minutes"}`;
  };
  for (const lang of ["vi", "en"]) {
    const labels = REVIEW_INTERVALS_MS.map((ms) => fmt(ms, lang));
    const hint = t(lang, "practice.scheduleHint");
    for (const label of labels) assert.ok(hint.includes(label), `${lang} hint must name "${label}": ${hint}`);
    REVIEW_INTERVALS_MS.forEach((ms, i) => assert.equal(t(lang, `schedule.iv${i}`), labels[i]));
    assert.equal(nextReview(undefined, false, 0).due, REVIEW_INTERVALS_MS[0]);
    assert.ok(hint.includes(fmt(REVIEW_INTERVALS_MS[0], lang)));
  }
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


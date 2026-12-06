import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY_MS } from "./review.ts";
import { buildTimelineItems, collectEntries, projectOccurrences } from "./diary.ts";

const NOW = Date.parse("2026-12-06T08:00:00.000Z");
const pair = (overrides = {}) => ({ id: "p1", english: "Hello.", vietnamese: "Xin chào.", difficult: false, ...overrides });
const lesson = (pairs) => ({
  id: "l1",
  title: "Bài 1",
  createdAt: "2026-12-01T08:00:00.000Z",
  pairs,
  currentIndex: 0,
  completed: true,
  completions: [{ id: "c1", at: "2026-12-02T09:30:00.000Z" }],
});

test("collectEntries gathers creations, grades, attempts, completions and recordings in time order", () => {
  const store = {
    version: 1,
    lessons: [lesson([pair({
      diary: [
        { id: "d2", at: "2026-12-02T09:00:00.000Z", kind: "not-ok" },
        { id: "d1", at: "2026-12-01T10:00:00.000Z", kind: "ok" },
      ],
      attempts: [{ id: "a1", at: "2026-12-01T11:00:00.000Z", score: 0.8 }],
    })])],
  };
  const entries = collectEntries(store, [{ lessonId: "l1", createdAt: "2026-12-03T07:00:00.000Z" }]);
  assert.deepEqual(entries.map((entry) => entry.kind), ["created", "ok", "attempt", "not-ok", "completed", "recording"]);
  assert.equal(entries[1].pairIndex, 0);
});

test("projection follows the Leitner intervals and then repeats every 14 days", () => {
  const store = { version: 1, lessons: [lesson([pair({ review: { step: 0, due: NOW + DAY_MS } })])] };
  const occurrences = projectOccurrences(store, NOW, NOW + 40 * DAY_MS);
  assert.deepEqual(occurrences.map((item) => Math.round((item.atMs - NOW) / DAY_MS)), [1, 4, 11, 25, 39]);
  assert.ok(occurrences.every((item) => !item.overdue));
});

test("overdue reviews move to today and continue on the next step", () => {
  const store = { version: 1, lessons: [lesson([pair({ review: { step: 1, due: NOW - 2 * DAY_MS } })])] };
  const occurrences = projectOccurrences(store, NOW, NOW + 30 * DAY_MS);
  assert.equal(occurrences[0].atMs, NOW);
  assert.equal(occurrences[0].overdue, true);
  assert.deepEqual(occurrences.slice(1).map((item) => Math.round((item.atMs - NOW) / DAY_MS)), [7, 21]);
});

test("unscheduled difficult sentences are overdue today with no future projection", () => {
  const store = { version: 1, lessons: [lesson([pair({ difficult: true })])] };
  const occurrences = projectOccurrences(store, NOW, NOW + 365 * DAY_MS);
  assert.deepEqual(occurrences.map((item) => [item.atMs, item.overdue]), [[NOW, true]]);
});

test("buildTimelineItems merges past entries and future occurrences", () => {
  const store = { version: 1, lessons: [lesson([pair({ review: { step: 3, due: NOW + DAY_MS } })])] };
  const items = buildTimelineItems(store, [], NOW);
  assert.ok(items.some((item) => item.source === "past" && item.entry.kind === "created"));
  assert.ok(items.some((item) => item.source === "future" && !item.occurrence.overdue));
});

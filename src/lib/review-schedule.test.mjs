import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY_MS } from "./review.ts";
import { dayOffset, dueCount, dueGroup, dueQueue, gradeHistory, overdueDueCount, readSchedulePrefs, scheduleItems, writeSchedulePrefs } from "./review-schedule.ts";

const NOW = Date.UTC(2026, 11, 6, 8, 0, 0);
const pair = (overrides = {}) => ({ id: "p1", english: "Hello.", vietnamese: "Xin chào.", difficult: false, ...overrides });
const storeWith = (pairs) => ({
  version: 1,
  lessons: [{ id: "l1", title: "Bài 1", createdAt: "2026-12-01T08:00:00.000Z", pairs, currentIndex: 0, completed: false }],
});

test("only graded, scheduled or flagged sentences enter the schedule", () => {
  const items = scheduleItems(storeWith([
    pair({ id: "plain" }),
    pair({ id: "graded", grades: [{ id: "g1", at: "2026-12-05T08:00:00.000Z", ok: true }], review: { step: 1, due: NOW + 3_600_000 } }),
    pair({ id: "hard", difficult: true }),
    pair({ id: "low", stats: { attempts: 1, best: 0.5, last: 0.5 } }),
  ]));
  assert.deepEqual(items.map((item) => item.pair.id), ["graded", "hard", "low"]);
  assert.equal(items[0].level, 1);
  assert.equal(items[1].unscheduled, true);
  assert.equal(items[1].dueMs, 0);
});

test("the due queue is all due sentences, longest overdue first", () => {
  const items = scheduleItems(storeWith([
    pair({ id: "soon", review: { step: 1, due: NOW - 1000 } }),
    pair({ id: "later", review: { step: 2, due: NOW + DAY_MS } }),
    pair({ id: "old", review: { step: 0, due: NOW - 5000 } }),
  ]));
  assert.deepEqual(dueQueue(items, NOW).map((item) => item.pair.id), ["old", "soon"]);
});

test("dueCount matches the due queue length, overdue included (ADR 0054)", () => {
  const store = storeWith([
    pair({ id: "overdue", review: { step: 0, due: NOW - DAY_MS } }),
    pair({ id: "now", review: { step: 1, due: NOW } }),
    pair({ id: "later-today", review: { step: 1, due: NOW + 3_600_000 } }),
    pair({ id: "unscheduled-hard", difficult: true }),
    pair({ id: "plain" }),
  ]);
  // Unscheduled flagged sentences carry dueMs 0, so dueQueue already counts
  // them as due now — same number the schedule hero line shows.
  assert.equal(dueCount(store, NOW), 3);
  assert.equal(dueCount(store, NOW + 3_600_000), 4);
  assert.equal(dueCount(storeWith([pair()]), NOW), 0);
});

test("overdueDueCount counts only scheduled sentences due before today (ADR 0067)", () => {
  const store = storeWith([
    pair({ id: "yesterday", review: { step: 0, due: NOW - DAY_MS } }),
    pair({ id: "earlier-today", review: { step: 1, due: NOW - 60_000 } }),
    pair({ id: "unscheduled-hard", difficult: true }),
    pair({ id: "later-today", review: { step: 1, due: NOW + 3_600_000 } }),
  ]);
  assert.equal(dueCount(store, NOW), 3);
  assert.equal(overdueDueCount(store, NOW), 1);
  assert.equal(overdueDueCount(storeWith([pair({ review: { step: 1, due: NOW - 60_000 } })]), NOW), 0);
});

test("due groups follow the mockup buckets", () => {
  assert.equal(dueGroup(NOW - 1000, NOW), 0);
  assert.equal(dueGroup(NOW + 3_600_000, NOW), 1);
  assert.equal(dueGroup(NOW + DAY_MS, NOW), 2);
  assert.equal(dueGroup(NOW + 3 * DAY_MS, NOW), 3);
  assert.equal(dueGroup(NOW + 30 * DAY_MS, NOW), 4);
  assert.equal(dayOffset(NOW - 5 * DAY_MS, NOW), 0);
});

test("schedule prefs: expanded defaults false, writes merge without clobbering (ADR 0079)", () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  globalThis.window = { dispatchEvent() {} };
  try {
    assert.deepEqual(readSchedulePrefs(), { enabled: false, expanded: false });
    writeSchedulePrefs({ expanded: true });
    assert.deepEqual(readSchedulePrefs(), { enabled: false, expanded: true });
    writeSchedulePrefs({ enabled: true });
    assert.deepEqual(readSchedulePrefs(), { enabled: true, expanded: true });
    writeSchedulePrefs({ expanded: false });
    assert.deepEqual(readSchedulePrefs(), { enabled: true, expanded: false });
  } finally { delete globalThis.localStorage; delete globalThis.window; }
});

test("grade history comes back newest first across lessons", () => {
  const store = storeWith([
    pair({
      grades: [
        { id: "g1", at: "2026-12-01T08:00:00.000Z", ok: true },
        { id: "g2", at: "2026-12-03T08:00:00.000Z", ok: false },
      ],
    }),
  ]);
  const history = gradeHistory(store);
  assert.deepEqual(history.map((entry) => [entry.pair.id, entry.ok]), [["p1", false], ["p1", true]]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRevisions, mergeLessonRevisions } from "./sync-core.ts";

const lesson = (id, title) => ({
  id,
  title,
  createdAt: "2026-01-01T00:00:00.000Z",
  pairs: [{ id: `${id}-pair`, english: "Hello.", vietnamese: "Xin chào.", difficult: false }],
  currentIndex: 0,
  completed: false,
});
const revision = (deviceId, entityId, changedAt, revisionId, value) => ({
  formatVersion: 1,
  deviceId,
  entityId,
  changedAt,
  revisionId,
  kind: value ? "lesson" : "tombstone",
  ...(value ? { lesson: value } : {}),
});

test("sync merges the newest lesson from another device without dropping local lessons", () => {
  const local = { version: 1, lessons: [lesson("local", "Local")] };
  const remote = revision("phone", "remote", "2026-12-01T00:00:00.000Z", "r1", lesson("remote", "Remote"));
  const result = mergeLessonRevisions(local, [remote], Date.parse("2026-12-05T00:00:00.000Z"));

  assert.deepEqual(result.lessons.map(({ id }) => id).sort(), ["local", "remote"]);
});

test("sync chooses a stable winner when two revisions have the same timestamp", () => {
  const first = revision("phone", "same", "2026-12-01T00:00:00.000Z", "z", lesson("same", "Phone"));
  const second = revision("tablet", "same", "2026-12-01T00:00:00.000Z", "a", lesson("same", "Tablet"));
  assert.equal(compareRevisions(first, second), -compareRevisions(second, first));
  assert.equal(mergeLessonRevisions({ version: 1, lessons: [] }, [first, second], Date.now()).lessons[0].title, "Tablet");
});

test("sync tombstones delete old copies but expire after ninety days", () => {
  const stale = revision("phone", "lesson", "2026-10-01T00:00:00.000Z", "old", lesson("lesson", "Old"));
  const deleted = revision("tablet", "lesson", "2026-10-02T00:00:00.000Z", "gone", null);
  const local = { version: 1, lessons: [lesson("lesson", "Old")] };

  assert.equal(mergeLessonRevisions(local, [stale, deleted], Date.parse("2026-10-03T00:00:00.000Z")).lessons.length, 0);
  assert.equal(mergeLessonRevisions(local, [stale, deleted], Date.parse("2027-01-02T00:00:00.000Z")).lessons.length, 1);
});

test("an edit later than a tombstone restores a lesson", () => {
  const deleted = revision("phone", "lesson", "2026-10-02T00:00:00.000Z", "gone", null);
  const edited = revision("tablet", "lesson", "2026-10-03T00:00:00.000Z", "back", lesson("lesson", "Restored"));
  assert.equal(mergeLessonRevisions({ version: 1, lessons: [] }, [deleted, edited], Date.parse("2026-10-04T00:00:00.000Z")).lessons[0].title, "Restored");
});

test("sync merges progress independently for each lesson and sentence field", () => {
  const study = lesson("lesson", "Study");
  study.pairs.push({ id: "lesson-pair-2", english: "Goodbye.", vietnamese: "Tạm biệt.", difficult: false });
  const local = { version: 1, lessons: [study] };
  const progress = (deviceId, changedAt, revisionId, fields) => ({
    formatVersion: 1,
    deviceId,
    entityId: "lesson",
    changedAt,
    revisionId,
    kind: "progress",
    fields,
  });
  const field = (deviceId, changedAt, revisionId, value) => ({ deviceId, changedAt, revisionId, value });
  const remoteA = progress("phone", "2026-12-01T00:00:00.000Z", "a", {
    "lesson:currentIndex": field("phone", "2026-12-01T00:00:00.000Z", "a", 1),
    "pair:lesson-pair:difficult": field("phone", "2026-12-01T00:00:00.000Z", "b", true),
    "pair:lesson-pair:attempt:phone-a": field("phone", "2026-12-01T00:00:00.000Z", "f", { id: "phone-a", at: "2026-12-01T00:00:00.000Z", score: 0.6 }),
  });
  const remoteB = progress("tablet", "2026-12-02T00:00:00.000Z", "c", {
    "lesson:completed": field("tablet", "2026-12-02T00:00:00.000Z", "c", true),
    "pair:lesson-pair:attempt:tablet-a": field("tablet", "2026-12-02T00:00:00.000Z", "d", { id: "tablet-a", at: "2026-12-02T00:00:00.000Z", score: 0.9 }),
    "pair:lesson-pair:attempt:tablet-b": field("tablet", "2026-12-02T00:00:00.000Z", "e", { id: "tablet-b", at: "2026-12-02T00:00:00.000Z", score: 0.8 }),
    "pair:lesson-pair:review": field("tablet", "2026-12-02T00:00:00.000Z", "e", { step: 1, due: 1234 }),
  });

  const merged = mergeLessonRevisions(local, [remoteA, remoteB], Date.parse("2026-12-03T00:00:00.000Z")).lessons[0];
  assert.equal(merged.currentIndex, 1);
  assert.equal(merged.completed, true);
  assert.equal(merged.pairs[0].difficult, true);
  assert.deepEqual(merged.pairs[0].stats, { attempts: 3, best: 0.9, last: 0.8 });
  assert.deepEqual(merged.pairs[0].attempts?.map((attempt) => attempt.id), ["phone-a", "tablet-a", "tablet-b"]);
  assert.deepEqual(merged.pairs[0].review, { step: 1, due: 1234 });
});

test("a later attempt tombstone clears an edited sentence's earlier attempts and stats", () => {
  const study = lesson("lesson", "Study");
  study.pairs[0].attempts = [{ id: "attempt-1", at: "2026-12-01T00:00:00.000Z", score: 0.9 }];
  study.pairs[0].stats = { attempts: 1, best: 0.9, last: 0.9 };
  const progress = (changedAt, fields) => ({
    formatVersion: 1,
    deviceId: "phone",
    entityId: "lesson",
    changedAt,
    revisionId: changedAt,
    kind: "progress",
    fields,
  });
  const field = (changedAt, value) => ({ deviceId: "phone", changedAt, revisionId: changedAt, value });
  const result = mergeLessonRevisions({ version: 1, lessons: [study] }, [
    progress("2026-12-01T00:00:00.000Z", {
      "pair:lesson-pair:attempt:attempt-1": field("2026-12-01T00:00:00.000Z", study.pairs[0].attempts[0]),
      "pair:lesson-pair:stats": field("2026-12-01T00:00:00.000Z", study.pairs[0].stats),
    }),
    progress("2026-12-02T00:00:00.000Z", {
      "pair:lesson-pair:attempt:attempt-1": field("2026-12-02T00:00:00.000Z", null),
      "pair:lesson-pair:stats": field("2026-12-02T00:00:00.000Z", null),
    }),
  ], Date.parse("2026-12-03T00:00:00.000Z")).lessons[0].pairs[0];
  assert.equal(result.stats, undefined);
  assert.deepEqual(result.attempts, []);
});

test("sync merges diary events and lesson completions from both devices", () => {
  const progress = (deviceId, changedAt, revisionId, fields) => ({
    formatVersion: 1,
    deviceId,
    entityId: "lesson",
    changedAt,
    revisionId,
    kind: "progress",
    fields,
  });
  const field = (deviceId, changedAt, revisionId, value) => ({ deviceId, changedAt, revisionId, value });
  const merged = mergeLessonRevisions({ version: 1, lessons: [lesson("lesson", "Study")] }, [
    progress("phone", "2026-12-01T00:00:00.000Z", "a", {
      "pair:lesson-pair:diary:phone-1": field("phone", "2026-12-01T00:00:00.000Z", "a", { id: "phone-1", at: "2026-12-01T08:00:00.000Z", kind: "ok" }),
      "lesson:completed:phone-c1": field("phone", "2026-12-01T00:00:00.000Z", "b", { id: "phone-c1", at: "2026-12-01T09:00:00.000Z" }),
    }),
    progress("tablet", "2026-12-02T00:00:00.000Z", "c", {
      "pair:lesson-pair:diary:tablet-1": field("tablet", "2026-12-02T00:00:00.000Z", "c", { id: "tablet-1", at: "2026-12-02T08:00:00.000Z", kind: "not-ok" }),
    }),
  ], Date.parse("2026-12-03T00:00:00.000Z")).lessons[0];
  assert.deepEqual(merged.pairs[0].diary?.map((event) => event.id), ["phone-1", "tablet-1"]);
  assert.deepEqual(merged.completions?.map((event) => event.id), ["phone-c1"]);
});

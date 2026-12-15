import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRevisions, fingerprint, lessonContent, progressValues, isEodDue, localDayKey, mergeLessonRevisions, storeIsDirty } from "./sync-core.ts";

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

test("sync merges grade history events from both devices", () => {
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
      "pair:lesson-pair:grade:phone-1": field("phone", "2026-12-01T00:00:00.000Z", "a", { id: "phone-1", at: "2026-12-01T08:00:00.000Z", ok: true }),
    }),
    progress("tablet", "2026-12-02T00:00:00.000Z", "c", {
      "pair:lesson-pair:grade:tablet-1": field("tablet", "2026-12-02T00:00:00.000Z", "c", { id: "tablet-1", at: "2026-12-02T08:00:00.000Z", ok: false }),
    }),
  ], Date.parse("2026-12-03T00:00:00.000Z")).lessons[0];
  assert.deepEqual(merged.pairs[0].grades?.map((grade) => grade.id), ["phone-1", "tablet-1"]);
  assert.deepEqual(merged.pairs[0].grades?.map((grade) => grade.ok), [true, false]);
});

const metaFor = (lessons, deviceId = "dev1") => ({
  initialized: true,
  deviceId,
  lastApplied: Object.fromEntries(lessons.map((item) => [item.id, fingerprint(item, deviceId)])),
});

test("dirty tracking: a store matching lastApplied fingerprints is clean (PO-D5)", () => {
  const store = { version: 1, lessons: [lesson("a", "A"), lesson("b", "B")] };
  assert.equal(storeIsDirty(store, metaFor(store.lessons)), false);
});

test("dirty tracking: progress edits, added lessons, and uninitialized meta are dirty (PO-D5)", () => {
  const base = lesson("a", "A");
  const meta = metaFor([base]);
  const progressEdited = { ...base, completed: true };
  assert.equal(storeIsDirty({ version: 1, lessons: [progressEdited] }, meta), true);
  const contentEdited = { ...base, pairs: [{ ...base.pairs[0], english: "Changed." }] };
  assert.equal(storeIsDirty({ version: 1, lessons: [contentEdited] }, meta), true);
  assert.equal(storeIsDirty({ version: 1, lessons: [base, lesson("new", "New")] }, meta), true);
  assert.equal(storeIsDirty({ version: 1, lessons: [base] }, { ...meta, initialized: false }), true);
  assert.equal(storeIsDirty({ version: 1, lessons: [base] }, undefined), true);
});

test("dirty tracking: a lesson deleted locally with its fingerprint still applied is dirty (PO-D5)", () => {
  const kept = lesson("kept", "Kept");
  const gone = lesson("gone", "Gone");
  const meta = metaFor([kept, gone]);
  assert.equal(storeIsDirty({ version: 1, lessons: [kept] }, meta), true);
  assert.equal(storeIsDirty({ version: 1, lessons: [kept, gone] }, meta), false);
});

test("dirty tracking: fields outside the fingerprint (publishing state) stay clean (PO-D5)", () => {
  const base = lesson("a", "A");
  const republished = { ...base, published: { at: "2026-12-01T00:00:00.000Z" } };
  assert.equal(storeIsDirty({ version: 1, lessons: [republished] }, metaFor([base])), false);
});

test("EOD due uses the local calendar day and a missing marker is due exactly once (PO-D2/PO-D5)", () => {
  const mondayMorning = new Date(2026, 11, 7, 8, 0).getTime();
  const mondayNight = new Date(2026, 11, 7, 23, 30).getTime();
  const tuesday = new Date(2026, 11, 8, 0, 30).getTime();
  assert.equal(localDayKey(mondayMorning), "2026-12-07");
  assert.equal(localDayKey(tuesday), "2026-12-08");
  assert.equal(isEodDue(undefined, mondayMorning), true);
  assert.equal(isEodDue(mondayMorning, mondayNight), false);
  assert.equal(isEodDue(mondayMorning, tuesday), true);
  assert.equal(isEodDue(tuesday, mondayMorning), false);
  assert.equal(isEodDue(mondayMorning, mondayMorning), false);
});

test("ADR 0091: sync write-quota day flips at local midnight, matching formatQuotaReset (ADR 0090)", () => {
  // Built from local components, so this pins the local boundary in any host timezone:
  // 23:59:59 local is still today, 00:00:00 local next day is a new quota day.
  const beforeMidnight = new Date(2026, 11, 10, 23, 59, 59).getTime();
  const atMidnight = new Date(2026, 11, 11, 0, 0, 0).getTime();
  assert.equal(localDayKey(beforeMidnight), "2026-12-10");
  assert.equal(localDayKey(atMidnight), "2026-12-11");
  assert.notEqual(localDayKey(beforeMidnight), localDayKey(atMidnight));
  // The minutes just before local midnight (e.g. 00:30 in UTC+7 is still the previous UTC
  // day) belong to the new local day in a UTC+ timezone and the old one in UTC-; either way
  // the key tracks local components, never toISOString() (UTC).
  const justAfter = new Date(2026, 11, 11, 0, 30).getTime();
  assert.equal(localDayKey(justAfter), "2026-12-11");
});

test("ADR 0066: lastListenedAt syncs as a progress field, absent on legacy lessons", () => {
  const listened = { ...lesson("lesson", "Study"), lastListenedAt: "2026-12-09T08:00:00.000Z" };
  assert.equal(progressValues(listened, "dev1")["lesson:lastListenedAt"], "2026-12-09T08:00:00.000Z");
  assert.equal(lessonContent(listened).lastListenedAt, undefined, "content revision excludes progress field");
  assert.equal("lesson:lastListenedAt" in progressValues(lesson("x", "X"), "dev1"), false, "legacy lesson has no field");
  const field = (deviceId, changedAt, revisionId, value) => ({ deviceId, changedAt, revisionId, value });
  const remote = { formatVersion: 1, deviceId: "phone", entityId: "lesson", changedAt: "2026-12-09T08:00:00.000Z", revisionId: "r", kind: "progress", fields: { "lesson:lastListenedAt": field("phone", "2026-12-09T08:00:00.000Z", "r", "2026-12-09T08:00:00.000Z") } };
  const merged = mergeLessonRevisions({ version: 1, lessons: [lesson("lesson", "Study")] }, [remote], Date.now()).lessons[0];
  assert.equal(merged.lastListenedAt, "2026-12-09T08:00:00.000Z");
  const bad = { ...remote, fields: { "lesson:lastListenedAt": field("phone", "2026-12-09T08:00:00.000Z", "r", "bogus") } };
  assert.equal(mergeLessonRevisions({ version: 1, lessons: [lesson("lesson", "Study")] }, [bad], Date.now()).lessons[0].lastListenedAt, undefined);
});

import { isRevision } from "./sync-core.ts";

test("isRevision accepts a Worker progress record carrying lesson:lastListenedAt (the live sync shape)", () => {
  const field = (value) => ({ changedAt: "2026-12-09T08:00:00.000Z", deviceId: "phone", revisionId: "r1", value });
  const record = {
    formatVersion: 1, deviceId: "phone", entityId: "lesson-x",
    changedAt: "2026-12-09T08:00:00.000Z", revisionId: "r1", kind: "progress",
    fields: {
      "lesson:currentIndex": field(2),
      "lesson:completed": field(false),
      "lesson:lastListenedAt": field("2026-12-09T08:00:00.000Z"),
      "pair:p1:difficult": field(true),
    },
  };
  assert.equal(isRevision(record), true);
  // Corrupt variants still rejected.
  assert.equal(isRevision({ ...record, fields: { ...record.fields, "lesson:lastListenedAt": field("bogus") } }), false);
  assert.equal(isRevision({ ...record, fields: { ...record.fields, "lesson:lastListenedAt": field(123) } }), false);
  assert.equal(isRevision({ ...record, fields: { "lesson:unknown": field(1) } }), false);
  // Older shape without lastListenedAt stays valid.
  const legacy = { ...record, fields: { "lesson:currentIndex": field(0) } };
  assert.equal(isRevision(legacy), true);
});

test("every key progressValues emits passes isRevision (writer/validator round-trip)", () => {
  const listened = { ...lesson("lesson", "Study"), lastListenedAt: "2026-12-09T08:00:00.000Z", currentIndex: 1, completed: true };
  listened.pairs[0] = { ...listened.pairs[0], difficult: true, stats: { attempts: 2, best: 0.8, last: 0.5 }, review: { step: 1, due: 1234 }, attempts: [{ id: "a1", at: "2026-12-09T08:00:00.000Z", score: 0.5 }], grades: [{ id: "g1", at: "2026-12-09T08:00:00.000Z", ok: true }] };
  const values = progressValues(listened, "dev1");
  const field = (value) => ({ changedAt: "2026-12-09T08:00:00.000Z", deviceId: "dev1", revisionId: "r", value });
  const record = { formatVersion: 1, deviceId: "dev1", entityId: "lesson", changedAt: "2026-12-09T08:00:00.000Z", revisionId: "r", kind: "progress", fields: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, field(v)])) };
  assert.equal(isRevision(record), true, Object.keys(values).join(","));
});

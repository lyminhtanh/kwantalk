import assert from "node:assert/strict";
import { test } from "node:test";
import { createLessonFromPairs, resegmentLessonSentences, restoreLessonBackup } from "./external-tools.ts";
import { isLessonStore } from "./lessons.ts";

const NOW = "2026-12-11T00:00:00.000Z";

function fakeStore(initial = []) {
  let store = { version: 1, lessons: initial };
  let n = 0;
  return {
    ports: {
      getStore: () => store,
      setStore: (updater) => { store = updater(store); },
      makeId: () => `id-${++n}`,
      now: () => NOW,
    },
    get store() { return store; },
  };
}

const existing = {
  id: "l1", title: "Phụ đề", createdAt: NOW, currentIndex: 0, completed: false,
  pairs: [{ id: "p1", english: "Old.", vietnamese: "Cũ.", difficult: false }],
};

test("creates a lesson with ms clips, origin, and a unique title", () => {
  const fake = fakeStore([existing]);
  const result = createLessonFromPairs({
    title: "Phụ đề",
    sentences: [
      { text: " Hello. ", translation: " Xin chào. ", clip: { startMs: 1200, endMs: 3400 } },
      { text: "Bye." },
    ],
    langPair: { practice: "en", meaning: "vi" },
    tags: ["a"],
    origin: { url: "https://example.com/subs", type: "subtitle" },
  }, fake.ports);
  assert.deepEqual(result, { ok: true, lessonId: "id-1", sentenceCount: 2, title: "Phụ đề (2)" });
  const lesson = fake.store.lessons[1];
  assert.equal(lesson.title, "Phụ đề (2)");
  assert.deepEqual(lesson.origin, { url: "https://example.com/subs", type: "subtitle" });
  assert.deepEqual(lesson.langPair, { practice: "en", meaning: "vi" });
  assert.deepEqual(lesson.tags, ["a"]);
  assert.deepEqual(lesson.pairs[0], { id: "id-2", english: "Hello.", vietnamese: "Xin chào.", difficult: false, clip: { startMs: 1200, endMs: 3400 } });
  assert.equal(lesson.pairs[1].vietnamese, "");
  assert.equal(isLessonStore(fake.store), true);
});

test("defaults langPair and derives the title from the first sentence", () => {
  const fake = fakeStore();
  const result = createLessonFromPairs({ sentences: [{ text: "First sentence here." }] }, fake.ports);
  assert.equal(result.ok, true);
  assert.equal(fake.store.lessons[0].title, "First sentence here.");
  assert.deepEqual(fake.store.lessons[0].langPair, { practice: "en", meaning: "vi" });
  assert.equal(fake.store.lessons[0].origin, undefined);
});

test("invalid input writes nothing", () => {
  const cases = [
    { sentences: [] },
    { sentences: [{ text: "  " }] },
    { sentences: [{ text: "Ok.", clip: { startMs: 500, endMs: 100 } }] },
    { sentences: [{ text: "Ok.", clip: { startMs: -1, endMs: 100 } }] },
    { sentences: [{ text: "Ok." }], langPair: { practice: "en", meaning: "en" } },
    { sentences: [{ text: "Ok." }], langPair: { practice: "xx", meaning: "vi" } },
    { sentences: [{ text: "Ok.", id: "dup" }, { text: "Again.", id: "dup" }] },
    { sentences: [{ text: "Ok." }], origin: { url: 42 } },
  ];
  for (const input of cases) {
    const fake = fakeStore([existing]);
    const result = createLessonFromPairs(input, fake.ports);
    assert.equal(result.ok, false, JSON.stringify(input));
    assert.equal(fake.store.lessons.length, 1);
  }
});

test("a lesson id collision writes nothing", () => {
  const fake = fakeStore([existing]);
  const ports = { ...fake.ports, makeId: () => "l1" };
  const result = createLessonFromPairs({ sentences: [{ text: "Ok." }] }, ports);
  assert.equal(result.ok, false);
  assert.equal(fake.store.lessons.length, 1);
});

test("a legacy lesson without origin still validates; unknown origin fields do not", () => {
  assert.equal(isLessonStore({ version: 1, lessons: [existing] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...existing, origin: { type: "subtitle" } }] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...existing, origin: { url: "u", evil: "x" } }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...existing, origin: "subtitle" }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...existing, origin: { url: 1 } }] }), false);
});

const segLesson = {
  id: "l2", title: "Seg", createdAt: NOW, currentIndex: 0, completed: true,
  pairs: [
    { id: "s1", english: "One two.", vietnamese: "Một hai.", difficult: true, clip: { startMs: 1000, endMs: 3000 }, stats: { attempts: 2, best: 0.9, last: 0.8 } },
    { id: "s2", english: "Three four.", vietnamese: "Ba bốn.", difficult: false, clip: { startMs: 3000, endMs: 5000 } },
    { id: "s3", english: "Five.", vietnamese: "Năm.", difficult: false, clip: { startMs: 6000, endMs: 7000 }, stats: { attempts: 1, best: 0.5, last: 0.5 } },
  ],
};

test("resegment replaces sentences, saves one-level backup, keeps span clip and first-source stats", () => {
  const fake = fakeStore([segLesson]);
  const result = resegmentLessonSentences(fake.ports, {
    lessonId: "l2",
    sentences: [
      { text: "One two three four.", translation: "Một hai ba bốn.", fromSentenceNumbers: [1, 2] },
      { text: "Five!", startSec: 8, endSec: 9.5, fromSentenceNumbers: [3] },
      { text: "Fresh." },
    ],
  });
  assert.deepEqual(result, { ok: true, lessonId: "l2", sentenceCount: 3 });
  const lesson = fake.store.lessons[0];
  assert.deepEqual(lesson.backupPairs, segLesson.pairs);
  assert.equal(lesson.backupAt, NOW);
  assert.equal(lesson.completed, false);
  assert.deepEqual(lesson.pairs[0].clip, { startMs: 1000, endMs: 5000 });
  assert.deepEqual(lesson.pairs[0].stats, { attempts: 2, best: 0.9, last: 0.8 });
  assert.equal(lesson.pairs[0].difficult, false);
  assert.deepEqual(lesson.pairs[1].clip, { startMs: 8000, endMs: 9500 });
  assert.deepEqual(lesson.pairs[1].stats, { attempts: 1, best: 0.5, last: 0.5 });
  assert.equal(lesson.pairs[2].clip, undefined);
  assert.equal(isLessonStore(fake.store), true);
});

test("non-contiguous sources keep no inherited clip; second resegment overwrites backup (one level)", () => {
  const fake = fakeStore([segLesson]);
  resegmentLessonSentences(fake.ports, { lessonId: "l2", sentences: [{ text: "A.", fromSentenceNumbers: [1, 3] }] });
  assert.equal(fake.store.lessons[0].pairs[0].clip, undefined);
  const afterFirst = fake.store.lessons[0].pairs;
  resegmentLessonSentences(fake.ports, { lessonId: "l2", sentences: [{ text: "B." }] });
  // Backup is now the post-first-resegment pairs, not the original lesson.
  assert.deepEqual(fake.store.lessons[0].backupPairs, afterFirst);
  const restored = restoreLessonBackup(fake.ports, "l2");
  assert.equal(restored.ok, true);
  assert.deepEqual(fake.store.lessons[0].pairs, afterFirst);
  // Swapping again returns to the pre-restore pairs.
  assert.equal(restoreLessonBackup(fake.ports, "l2").ok, true);
  assert.equal(fake.store.lessons[0].pairs[0].english, "B.");
});

test("resegment errors write nothing; preserveOriginalBackup=false leaves backup untouched", () => {
  const cases = [
    { lessonId: "nope", sentences: [{ text: "Ok." }] },
    { lessonId: "l2", sentences: [] },
    { lessonId: "l2", sentences: [{ text: " " }] },
    { lessonId: "l2", sentences: [{ text: "Ok.", fromSentenceNumbers: [4] }] },
    { lessonId: "l2", sentences: [{ text: "Ok.", fromSentenceNumbers: [1, 1] }] },
    { lessonId: "l2", sentences: [{ text: "Ok.", startSec: 5, endSec: 1 }] },
    { lessonId: "l2", sentences: [{ text: "Ok.", startSec: -1 }] },
    { lessonId: "l2", sentences: [{ text: "Ok." }, { text: " " }] },
  ];
  for (const input of cases) {
    const fake = fakeStore([segLesson]);
    assert.equal(resegmentLessonSentences(fake.ports, input).ok, false, JSON.stringify(input));
    assert.deepEqual(fake.store.lessons[0], segLesson);
  }
  const fake = fakeStore([segLesson]);
  assert.equal(resegmentLessonSentences(fake.ports, { lessonId: "l2", sentences: [{ text: "New." }], preserveOriginalBackup: false }).ok, true);
  assert.equal(fake.store.lessons[0].backupPairs, undefined);
  assert.equal(restoreLessonBackup(fake.ports, "l2").ok, false);
  assert.equal(restoreLessonBackup(fake.ports, "missing").ok, false);
});

test("validator accepts valid backupPairs and rejects malformed backup fields", () => {
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...segLesson, backupPairs: segLesson.pairs, backupAt: NOW }] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...segLesson, backupPairs: [{ id: "x" }] }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...segLesson, backupPairs: "no" }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...segLesson, backupAt: "not-a-date" }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...segLesson, backupAt: 123 }] }), false);
});

import { enrichLessonTranslations } from "./external-tools.ts";

const enrichLesson = {
  id: "l3", title: "Enrich", createdAt: NOW, currentIndex: 0, completed: false,
  pairs: [
    { id: "e1", english: "Hello.", vietnamese: "Chào.", difficult: true, clip: { startMs: 0, endMs: 1000 }, stats: { attempts: 3, best: 0.7, last: 0.6 } },
    { id: "e2", english: "Bye.", vietnamese: "", difficult: false },
    { id: "e3", english: "Thanks.", vietnamese: "Cảm ơn.", difficult: false, note: "old note" },
  ],
};

test("enrich replaces only targeted translations, keeps id/clip/stats/text, stores note", () => {
  const fake = fakeStore([enrichLesson]);
  const result = enrichLessonTranslations(fake.ports, {
    lessonId: "l3", translationLang: "vi",
    updates: [
      { sentenceNumber: 1, translation: " Xin chào. ", note: "greeting" },
      { sentenceNumber: 2, translation: "Tạm biệt." },
    ],
  });
  assert.deepEqual(result, { ok: true, lessonId: "l3", sentenceCount: 3 });
  const pairs = fake.store.lessons[0].pairs;
  assert.deepEqual(pairs[0], { ...enrichLesson.pairs[0], vietnamese: "Xin chào.", note: "greeting" });
  assert.deepEqual(pairs[1], { ...enrichLesson.pairs[1], vietnamese: "Tạm biệt." });
  assert.deepEqual(pairs[2], enrichLesson.pairs[2]); // untouched, existing note kept
  assert.equal(fake.store.lessons[0].translationLang, undefined);
  assert.equal(isLessonStore(fake.store), true);
});

test("enrich errors write nothing (no partial writes)", () => {
  const cases = [
    { lessonId: "missing", updates: [{ sentenceNumber: 1, translation: "X." }] },
    { lessonId: "l3", updates: [] },
    { lessonId: "l3", updates: [{ sentenceNumber: 0, translation: "X." }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 4, translation: "X." }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 1.5, translation: "X." }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 1, translation: "  " }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 1 }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 1, translation: "x".repeat(10001) }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 1, translation: "Ok.", note: "n".repeat(241) }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 1, translation: "Ok.", note: 5 }] },
    { lessonId: "l3", updates: [{ sentenceNumber: 1, translation: "Ok." }, { sentenceNumber: 1, translation: "Again." }] },
    // One good + one bad: nothing written.
    { lessonId: "l3", updates: [{ sentenceNumber: 1, translation: "New." }, { sentenceNumber: 9, translation: "Bad." }] },
  ];
  for (const input of cases) {
    const fake = fakeStore([enrichLesson]);
    assert.equal(enrichLessonTranslations(fake.ports, input).ok, false, JSON.stringify(input).slice(0, 120));
    assert.deepEqual(fake.store.lessons[0], enrichLesson);
  }
});

test("validator: note correct type/length ok, old pairs without note ok, wrong note/unknown field rejected", () => {
  const withNote = { ...enrichLesson, pairs: [{ ...enrichLesson.pairs[0], note: "n".repeat(240) }] };
  assert.equal(isLessonStore({ version: 1, lessons: [withNote] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [enrichLesson] }), true);
  const badNote = { ...enrichLesson, pairs: [{ ...enrichLesson.pairs[0], note: 42 }] };
  assert.equal(isLessonStore({ version: 1, lessons: [badNote] }), false);
  const longNote = { ...enrichLesson, pairs: [{ ...enrichLesson.pairs[0], note: "n".repeat(241) }] };
  assert.equal(isLessonStore({ version: 1, lessons: [longNote] }), false);
  const unknownField = { ...enrichLesson, pairs: [{ ...enrichLesson.pairs[0], bogus: "x" }] };
  assert.equal(isLessonStore({ version: 1, lessons: [unknownField] }), false);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { createLessonFromPairs } from "./external-tools.ts";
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

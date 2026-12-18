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

test("validator: note correct type/length ok, old pairs without note ok, wrong note rejected", () => {
  const withNote = { ...enrichLesson, pairs: [{ ...enrichLesson.pairs[0], note: "n".repeat(240) }] };
  assert.equal(isLessonStore({ version: 1, lessons: [withNote] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [enrichLesson] }), true);
  const badNote = { ...enrichLesson, pairs: [{ ...enrichLesson.pairs[0], note: 42 }] };
  assert.equal(isLessonStore({ version: 1, lessons: [badNote] }), false);
  const longNote = { ...enrichLesson, pairs: [{ ...enrichLesson.pairs[0], note: "n".repeat(241) }] };
  assert.equal(isLessonStore({ version: 1, lessons: [longNote] }), false);
});

import { cleanLessonRepetitions } from "./external-tools.ts";

const cleanLesson = {
  id: "l4", title: "Clean", createdAt: NOW, currentIndex: 0, completed: false,
  pairs: [
    { id: "c1", english: "Um, I I think we should go um now.", vietnamese: "Tôi nghĩ nên đi.", difficult: true, clip: { startMs: 0, endMs: 2000 }, stats: { attempts: 2, best: 0.8, last: 0.7 } },
    { id: "c2", english: "Keep me.", vietnamese: "Giữ tôi.", difficult: false },
    { id: "c3", english: "Exactly this.", vietnamese: "Đúng vậy.", difficult: false },
  ],
};

test("clean replaces only proposed sentences, keeps id/clip/stats, note holds raw original", () => {
  const fake = fakeStore([cleanLesson]);
  const result = cleanLessonRepetitions(fake.ports, {
    lessonId: "l4", aggressiveness: "light",
    cleanedSentences: [
      { sentenceNumber: 1, cleanedText: "I think we should go now.", translation: "Tôi nghĩ nên đi bây giờ.", removedPatterns: ["um", "stutter"] },
      { sentenceNumber: 3, cleanedText: "Exactly this." },
    ],
  });
  assert.deepEqual(result, { ok: true, lessonId: "l4", sentenceCount: 3 });
  const pairs = fake.store.lessons[0].pairs;
  assert.equal(pairs[0].english, "I think we should go now.");
  assert.equal(pairs[0].vietnamese, "Tôi nghĩ nên đi bây giờ.");
  assert.equal(pairs[0].id, "c1");
  assert.deepEqual(pairs[0].clip, { startMs: 0, endMs: 2000 });
  assert.deepEqual(pairs[0].stats, { attempts: 2, best: 0.8, last: 0.7 });
  assert.equal(pairs[0].note, "Raw: Um, I I think we should go um now. | removed: um, stutter");
  assert.deepEqual(pairs[1], cleanLesson.pairs[1]); // not proposed: untouched
  assert.equal(pairs[2].english, "Exactly this.");
  assert.equal(pairs[2].note, undefined); // unchanged text: no raw note
  assert.equal(isLessonStore(fake.store), true);
});

test("clean: standard is only a pass-through (core never cleans by itself); keepRawTextInNote=false writes no note", () => {
  // Proposal still carries the filler: core records it verbatim under both levels.
  for (const aggressiveness of ["light", "standard"]) {
    const f = fakeStore([cleanLesson]);
    const result = cleanLessonRepetitions(f.ports, {
      lessonId: "l4", aggressiveness, keepRawTextInNote: false,
      cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Um, I I think we should go um now." }],
    });
    assert.equal(result.ok, true);
    assert.equal(f.store.lessons[0].pairs[0].english, "Um, I I think we should go um now.");
    assert.equal(f.store.lessons[0].pairs[0].note, undefined);
  }
});

test("clean: raw note truncates to 240 chars, removedPatterns dropped when they do not fit whole", () => {
  const longLesson = { ...cleanLesson, pairs: [{ id: "x1", english: "word ".repeat(60).trim(), vietnamese: "", difficult: false }] };
  const fake = fakeStore([longLesson]);
  const result = cleanLessonRepetitions(fake.ports, {
    lessonId: "l4",
    cleanedSentences: [{ sentenceNumber: 1, cleanedText: "word word word.", removedPatterns: ["filler-a-very-long-pattern-name"] }],
  });
  assert.equal(result.ok, true);
  const note = fake.store.lessons[0].pairs[0].note;
  assert.equal(note.length, 240);
  assert.ok(!note.includes("removed:"), "patterns that do not fit whole are dropped, not truncated in");
  assert.equal(isLessonStore(fake.store), true);
});

test("clean errors write nothing (no partial writes), incl. implausible length jumps", () => {
  const cases = [
    { lessonId: "missing", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Ok." }] },
    { lessonId: "l4", cleanedSentences: [] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 0, cleanedText: "Ok." }] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 4, cleanedText: "Ok." }] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1.5, cleanedText: "Ok." }] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "  " }] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1 }] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "x".repeat(10001) }] },
    { lessonId: "l4", aggressiveness: "heavy", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Ok." }] },
    { lessonId: "l4", keepRawTextInNote: "yes", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Ok." }] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Ok.", removedPatterns: [5] }] },
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Ok." }, { sentenceNumber: 1, cleanedText: "Again." }] },
    // One good + one bad: nothing written.
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "I think we should go now." }, { sentenceNumber: 9, cleanedText: "Bad." }] },
    // Implausibly longer than the original.
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 2, cleanedText: "Keep me. " + "extra ".repeat(30) }] },
    // Drops far more than stripFillersAndStutters would.
    { lessonId: "l4", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Go." }] },
  ];
  for (const input of cases) {
    const fake = fakeStore([cleanLesson]);
    assert.equal(cleanLessonRepetitions(fake.ports, input).ok, false, JSON.stringify(input).slice(0, 120));
    assert.deepEqual(fake.store.lessons[0], cleanLesson);
  }
});

test("B1: bad URLs stripped not fail, level/tags sanitized, blobUrl never persisted, clip clamp/drop",()=>{
  const fake=fakeStore();
  const res=createLessonFromPairs({
    coverImageUrl:"javascript:alert(1)", level:"expert", topicTags:["food",42,"travel"], durationMs:5000,
    sentences:[
      {text:"Hello world.", translation:"Chào.", imageUrl:"//evil.com/x.png", visualRef:"img-1", clipStartMs:0, clipEndMs:9000, audio:{status:"recorded",blobUrl:"blob:xyz",trimEndMs:9999}, tokens:[{text:"Hello",startChar:0,endChar:5},{text:"bad",startChar:9,endChar:99}]},
      {text:"Second.", imageUrl:"data:image/png;base64,AAA", clip:{startMs:500,endMs:100}},
      {text:"Third.", imageUrl:"https://cdn.example.com/a.png", clip:{startMs:-1,endMs:10}},
      {text:"Fourth.", imageUrl:"../secret.png"},
      {text:"Minimal."},
    ]}, fake.ports);
  assert.equal(res.ok,true);
  assert.ok(Array.isArray(res.warnings)&&res.warnings.length>=5, JSON.stringify(res.warnings));
  assert.ok(res.warnings.some(w=>w.includes("clamped clip")));
  assert.ok(res.warnings.some(w=>w.includes("stripped")));
  const l=fake.store.lessons[0];
  assert.equal(l.coverImageUrl,undefined);
  assert.equal(l.metadata.level,undefined);
  assert.deepEqual(l.metadata.topicTags,["food","travel"]);
  assert.equal(l.metadata.durationMs,5000);
  assert.equal(l.pairs[0].imageUrl,undefined);
  assert.equal(l.pairs[0].visualRef,"img-1");
  assert.deepEqual(l.pairs[0].clip,{startMs:0,endMs:5000});
  assert.equal(l.pairs[0].audio.blobUrl,undefined);
  assert.equal(l.pairs[0].audio.trimEndMs,5000);
  assert.equal(l.pairs[0].tokens.length,1);
  assert.equal(l.pairs[1].imageUrl,undefined); assert.equal(l.pairs[1].clip,undefined);
  assert.equal(l.pairs[2].imageUrl,"https://cdn.example.com/a.png"); assert.equal(l.pairs[2].clip,undefined);
  assert.equal(l.pairs[3].imageUrl,undefined);
  assert.ok(!JSON.stringify(l).includes("blob:"));
  assert.equal(isLessonStore(fake.store),true);
});
test("targetHighlightWords round-trip through lesson JSON while legacy highlightWords stay unchanged", () => {
  const legacy = fakeStore();
  const legacyResult = createLessonFromPairs({ sentences: [{ text: "Hello.", translation: "Xin chào.", highlightWords: ["Hello"] }] }, legacy.ports);
  assert.equal(legacyResult.ok, true);
  assert.deepEqual(legacy.store.lessons[0].pairs[0].highlightWords, ["Hello"]);
  assert.equal(legacy.store.lessons[0].pairs[0].targetHighlightWords, undefined);

  const current = fakeStore();
  const result = createLessonFromPairs({ sentences: [{ text: "Hello.", translation: "Xin chào.", highlightWords: ["Hello"], targetHighlightWords: ["chào"] }] }, current.ports);
  assert.equal(result.ok, true);
  assert.deepEqual(current.store.lessons[0].pairs[0].highlightWords, ["Hello"]);
  assert.deepEqual(current.store.lessons[0].pairs[0].targetHighlightWords, ["chào"]);
  assert.deepEqual(JSON.parse(JSON.stringify(current.store)).lessons[0].pairs[0].targetHighlightWords, ["chào"]);
  assert.equal(isLessonStore(current.store), true);
});

test("B1: spec aliases mapped, backward compat minimal",()=>{
  const fake=fakeStore();
  const res=createLessonFromPairs({sourceUrl:"https://example.com/src",sourceType:"video",language:"en",targetLanguage:"vi", sentences:[{text:"Only text."}]}, fake.ports);
  assert.equal(res.ok,true); assert.equal(res.warnings,undefined);
  const l=fake.store.lessons[0];
  assert.deepEqual(l.origin,{url:"https://example.com/src",type:"video"});
  assert.deepEqual(l.langPair,{practice:"en",meaning:"vi"});
});
test("B1: validator rejects malformed rich fields, accepts absent",()=>{
  const base={id:"x",title:"T",createdAt:NOW,currentIndex:0,completed:false,pairs:[{id:"p",english:"Hi.",vietnamese:"",difficult:false,highlightWords:["Hi"],tokens:[{text:"Hi",startChar:0,endChar:2}]}]};
  assert.equal(isLessonStore({version:1,lessons:[base]}),true);
  assert.equal(isLessonStore({version:1,lessons:[{...base,coverImageUrl:5}]}),false);
  assert.equal(isLessonStore({version:1,lessons:[{...base,metadata:{level:"expert"}}]}),false);
  assert.equal(isLessonStore({version:1,lessons:[{...base,pairs:[{...base.pairs[0],tokens:[{text:"Hi"}]}]}]}),false);
  assert.equal(isLessonStore({version:1,lessons:[{...base,pairs:[{...base.pairs[0],audio:{blobUrl:"blob:x"}}]}]}),false);
});

test("BWF: bare endMs/startMs survive, precedence clip{endMs}>clipEndMs>endMs, overlap+>30s warnings, provenance round-trip",()=>{
  const fake=fakeStore();
  const res=createLessonFromPairs({
    title:"BWF mini", sourceName:"BWF TV", sourceType:"youtube", sourceUrl:"https://youtube.com/watch?v=x",
    language:"en", targetLanguage:"vi",
    metadata:{channelOrAuthor:"BWF TV", durationMs:487000, level:"intermediate", topicTags:["badminton"], recordingGuide:{mode:"tab-audio",autoAdvance:false}},
    sentences:[
      {id:"s-01", text:"What a save.", translation:"Cứu cầu.", clipStartMs:1000, endMs:8000},
      {id:"s-02", text:"Second sentence here.", translation:"Câu hai.", startMs:7000, endMs:14000},
      {id:"s-03", text:"Long third sentence.", translation:"Câu ba.", clip:{startMs:408000,endMs:468000}, clipEndMs:410000, endMs:5000},
    ]}, fake.ports);
  assert.equal(res.ok,true,JSON.stringify(res));
  const l=fake.store.lessons[0];
  assert.deepEqual(l.pairs.map(p=>p.clip),[{startMs:1000,endMs:8000},{startMs:7000,endMs:14000},{startMs:408000,endMs:468000}]);
  assert.ok(!res.warnings?.some(w=>w.includes("dropped out-of-range clip")), JSON.stringify(res.warnings));
  assert.ok(res.warnings.some(w=>w.includes("s-01")&&w.includes("s-02")&&w.includes("overlap")), JSON.stringify(res.warnings));
  assert.ok(res.warnings.some(w=>w.includes("s-03")&&w.includes("clip dài bất thường")), JSON.stringify(res.warnings));
  assert.equal(l.origin.name,"BWF TV"); assert.equal(l.metadata.channelOrAuthor,"BWF TV");
  assert.equal(isLessonStore(fake.store),true);
});

test("TED: numeric id, string speakingNotes, metadata.url/channelName/publishDate/timingMode, coverImageUrl, estimated clip warning",()=>{
  const fake=fakeStore();
  const res=createLessonFromPairs({
    title:"TED mini", coverImageUrl:"https://lh3.googleusercontent.com/abc=w1200", sourceType:"youtube", language:"en", targetLanguage:"vi",
    metadata:{url:"http://www.youtube.com/watch?v=xyz", channelName:"TED", publishDate:"2024-01-15", durationMs:1159000, timingMode:"estimated_sequential"},
    sentences:[
      {id:1, text:"Hello world of ideas.", translation:"Xin chào.", clipStartMs:0, endMs:42000, speakingNotes:"Stress HELLO", highlightWords:["world of ideas"]},
      {id:2, text:"Second sentence here.", translation:"Câu hai.", clipStartMs:42000, endMs:94000, speakingNotes:{focus:"obj form", ipaHint:"IPA"}},
      {id:10, text:"Last long clip sentence.", translation:"Cuối.", clipStartMs:940000, endMs:1159000, speakingNotes:"final note"},
    ]}, fake.ports);
  assert.equal(res.ok,true,JSON.stringify(res));
  const l=fake.store.lessons[0];
  assert.equal(l.coverImageUrl,"https://lh3.googleusercontent.com/abc=w1200");
  assert.equal(l.origin.url,"https://www.youtube.com/watch?v=xyz");
  assert.equal(l.origin.name,"TED");
  assert.equal(l.metadata.channelOrAuthor,"TED");
  assert.equal(l.metadata.publishedAt,"2024-01-15");
  assert.equal(l.metadata.timingMode,"estimated_sequential");
  assert.equal(l.metadata.durationMs,1159000);
  assert.deepEqual(l.pairs.map(p=>p.id),["1","2","10"]);
  assert.deepEqual(l.pairs[0].speakingNotes,{focus:"Stress HELLO"});
  assert.deepEqual(l.pairs[1].speakingNotes,{focus:"obj form",ipaHint:"IPA"});
  assert.deepEqual(l.pairs[2].speakingNotes,{focus:"final note"});
  assert.deepEqual(l.pairs[2].clip,{startMs:940000,endMs:1159000});
  assert.ok(res.warnings.some(w=>w.includes("http->https")),JSON.stringify(res.warnings));
  assert.ok(res.warnings.some(w=>w.includes("estimated clip")&&w.includes("not real boundaries")),JSON.stringify(res.warnings));
  assert.equal(isLessonStore(fake.store),true);
});

test("FB-Reel: facebook_reel type, metadata.url/topic/coverage, index ids, visualRef tag, end<start clip dropped sentence kept",()=>{
  const fake=fakeStore();
  const res=createLessonFromPairs({
    title:"Friends 16", sourceType:"facebook_reel", sourceName:"Phan Phuc Thien Phuoc", language:"en", targetLanguage:"vi",
    metadata:{url:"https://www.facebook.com/reel/1170301862413801", durationMs:356000, transcriptCoverageEndMs:51000, topic:"Everyday English from Friends"},
    sentences:[
      {index:1, text:"All right, I gotta go.", translation:"Được rồi.", clipStartMs:0, endMs:7000, visualRef:"image_agent_tag_4746910208708073273", highlightWords:["All right","gotta go"], speakingNotes:"Stress right."},
      {index:2, text:"I'm taking Ben to the park.", translation:"Mình đưa Ben.", clipStartMs:7000, endMs:14000, visualRef:"image_agent_tag_4746910208708075356"},
      {index:30, text:"Typo clip sentence.", translation:"Câu typo.", clipStartMs:203000, endMs:21000},
      {index:50, text:"Last one.", translation:"Cuối.", clipStartMs:343000, endMs:350000},
      {index:50, text:"Dup index.", translation:"Trùng.", clipStartMs:350000, endMs:356000},
    ]}, fake.ports);
  assert.equal(res.ok,true,JSON.stringify(res));
  const l=fake.store.lessons[0];
  assert.deepEqual(l.origin,{type:"facebook_reel",url:"https://www.facebook.com/reel/1170301862413801",name:"Phan Phuc Thien Phuoc"});
  assert.deepEqual(l.metadata.topicTags,["Everyday English from Friends"]);
  assert.equal(l.metadata.durationMs,356000);
  assert.equal(l.pairs[0].id,"1"); assert.equal(l.pairs[1].id,"2");
  assert.equal(l.pairs[0].visualRef,"image_agent_tag_4746910208708073273");
  assert.deepEqual(l.pairs[0].highlightWords,["All right","gotta go"]);
  assert.equal(l.pairs[0].speakingNotes.focus,"Stress right.");
  assert.deepEqual(l.pairs[0].clip,{startMs:0,endMs:7000});
  // typo: sentence kept, clip dropped
  assert.equal(l.pairs[2].english,"Typo clip sentence."); assert.equal(l.pairs[2].clip,undefined);
  assert.ok(res.warnings.some(w=>w.includes("dropped out-of-range clip")),JSON.stringify(res.warnings));
  // duplicate index: generated id, warned, gap warned
  assert.notEqual(l.pairs[4].id,"50");
  assert.ok(res.warnings.some(w=>w.includes("duplicate sentence index")),JSON.stringify(res.warnings));
  assert.ok(res.warnings.some(w=>w.includes("index gap")),JSON.stringify(res.warnings));
  // exactly ONE coverage warning naming count beyond 51000 (s50 + dup = 2 clips; typo clip already dropped)
  const cov=res.warnings.filter(w=>w.includes("transcriptCoverageEndMs"));
  assert.equal(cov.length,1,JSON.stringify(res.warnings)); assert.match(cov[0],/2 sentence clip/);
  assert.equal(isLessonStore(fake.store),true);
});

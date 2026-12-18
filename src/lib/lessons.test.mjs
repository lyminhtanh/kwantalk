import assert from "node:assert/strict";
import { test } from "node:test";
import { applyLatestTally, buildHighlightSpans, buildSampleLesson, byLastListenedDesc, detectLessonJson, editPairText, isLessonStore, lessonLangPair, lessonVisualPair, parseLines, pauseMs, promptTextForPair, SAMPLE_LESSON_ID, snapPauseScale, stepIsPracticeSentence, stepsForPair, withoutSampleLesson } from "./lessons.ts";
import { vaultPairsOf } from "./vaults.ts";

const ids = () => {
  let n = 0;
  return () => `id-${++n}`;
};

test("a line without a Vietnamese part parses as an English-only pair", () => {
  const { pairs, errors } = parseLines("Hello world.\nGoodbye. | Tạm biệt.\nTrailing |", ids());
  assert.deepEqual(errors, []);
  assert.deepEqual(pairs.map((pair) => [pair.english, pair.vietnamese]), [
    ["Hello world.", ""],
    ["Goodbye.", "Tạm biệt."],
    ["Trailing", ""],
  ]);
});

test("a line without English is still an error", () => {
  const { pairs, errors } = parseLines("| chỉ có tiếng Việt", ids());
  assert.deepEqual(pairs, []);
  assert.equal(errors.length, 1);
});

test("a store holding an English-only pair is valid", () => {
  const store = {
    version: 1,
    lessons: [{
      id: "l1", title: "Bài chỉ có Anh", createdAt: "2026-12-05T00:00:00.000Z", currentIndex: 0, completed: false,
      pairs: [{ id: "p1", english: "Hello world.", vietnamese: "", difficult: false }],
    }],
  };
  assert.equal(isLessonStore(store), true);
});

test("snapPauseScale maps old free-form scales to the nearest preset", () => {
  assert.equal(snapPauseScale(0.1), 0.7);
  assert.equal(snapPauseScale(0.9), 0.7);
  assert.equal(snapPauseScale(1), 1.1);
  assert.equal(snapPauseScale(1.25), 1.1);
  assert.equal(snapPauseScale(1.45), 1.1);
  assert.equal(snapPauseScale(1.5), 1.8);
  assert.equal(snapPauseScale(3), 1.8);
  assert.equal(snapPauseScale(Number.NaN), 1.1);
});

test("the sample lesson is an ordinary four-pair lesson with a stable id", () => {
  const lesson = buildSampleLesson(ids(), "2026-12-05T00:00:00.000Z");
  assert.equal(lesson.id, SAMPLE_LESSON_ID);
  assert.equal(lesson.sample, true);
  assert.equal(lesson.title, "Bài mẫu");
  assert.equal(lesson.pairs.length, 4);
  assert.equal(lesson.pairs[0].english, "I would like a cup of coffee.");
  assert.equal(isLessonStore({ version: 1, lessons: [lesson] }), true);
  const own = { ...lesson, id: "own-1", sample: false, title: "Bài thật" };
  assert.deepEqual(withoutSampleLesson([lesson, own]).map((item) => item.id), ["own-1"]);
  assert.deepEqual(withoutSampleLesson([own]).map((item) => item.id), ["own-1"]);
});

const pair = (english, vietnamese) => ({ id: "p", english, vietnamese, difficult: false });
const shape = (steps) => steps.map((step) => [step.kind, step.lang, step.pauseAfterMs, step.listen]);

test("vi-first: Vietnamese prompt, long listening pause, English model twice, then reveal", () => {
  const steps = stepsForPair(pair("I would like a cup of coffee.", "Tôi muốn một tách cà phê."), 0, 1, "vi-first", false);
  assert.deepEqual(shape(steps), [
    ["prompt", "vi-VN", 5300, true],
    ["model", "en-US", 600, false],
    ["model", "en-US", 600, false],
    ["reveal", "en-US", 0, false],
  ]);
  assert.equal(steps[0].text, "Tôi muốn một tách cà phê.");
  assert.equal(steps[1].text, "I would like a cup of coffee.");
});

test("en-first: English once, long listening pause, reveal, no Vietnamese audio when speakVi is off", () => {
  const steps = stepsForPair(pair("I would like a cup of coffee.", "Tôi muốn một tách cà phê."), 2, 1, "en-first", false);
  assert.deepEqual(shape(steps), [
    ["prompt", "en-US", 5300, true],
    ["reveal", "en-US", 0, false],
  ]);
});

test("en-first with speakVi: Vietnamese is spoken right after the reveal", () => {
  const steps = stepsForPair(pair("I would like a cup of coffee.", "Tôi muốn một tách cà phê."), 0, 1, "en-first", true);
  assert.deepEqual(shape(steps), [
    ["prompt", "en-US", 5300, true],
    ["reveal", "en-US", 0, false],
    ["model", "vi-VN", 600, false],
  ]);
  assert.equal(steps[2].text, "Tôi muốn một tách cà phê.");
});

test("vi-first without Vietnamese: English twice, the long pause between them", () => {
  const steps = stepsForPair(pair("I would like a cup of coffee.", ""), 0, 1, "vi-first", false);
  assert.deepEqual(shape(steps), [
    ["model", "en-US", 5300, true],
    ["model", "en-US", 600, false],
    ["reveal", "en-US", 0, false],
  ]);
});

test("a Japanese pair plays with Japanese and Vietnamese voice languages", () => {
  const steps = stepsForPair(pair("こんにちは、元気ですか。", "Xin chào, bạn có khỏe không?"), 0, 1, "vi-first", false, { practice: "ja", meaning: "vi" });
  assert.deepEqual(shape(steps).map(([kind, lang]) => [kind, lang]), [
    ["prompt", "vi-VN"],
    ["model", "ja-JP"],
    ["model", "ja-JP"],
    ["reveal", "ja-JP"],
  ]);
  assert.equal(steps[1].text, "こんにちは、元気ですか。");
});

test("the listening pause grows with character count when a language has no word spaces", () => {
  assert.ok(pauseMs("こんにちは、元気ですか。今日はよい天気ですね。", 1) > pauseMs("こんにちは。", 1));
  assert.equal(pauseMs("I would like a cup of coffee.", 1), 5300);
});

test("a lesson with a language pair and tags is valid, an unknown language is not", () => {
  const base = { id: "l1", title: "Bài Nhật", createdAt: "2026-12-05T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [{ id: "p1", english: "こんにちは。", vietnamese: "Xin chào.", difficult: false }] };
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, langPair: { practice: "ja", meaning: "vi" }, tags: ["nhật", "chào hỏi"] }] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, langPair: { practice: "xx", meaning: "vi" } }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, tags: "nhật" }] }), false);
  assert.deepEqual(lessonLangPair(base), { practice: "en", meaning: "vi" });
  assert.deepEqual(lessonLangPair({ ...base, langPair: { practice: "ja", meaning: "zh" } }), { practice: "ja", meaning: "zh" });
});

test("vaultPairsOf lists each pair once, English–Vietnamese first", () => {
  const mk = (id, langPair) => ({ id, title: id, createdAt: "", currentIndex: 0, completed: false, pairs: [], ...(langPair ? { langPair } : {}) });
  const pairs = vaultPairsOf([
    mk("a", { practice: "ja", meaning: "vi" }),
    mk("b"),
    mk("c", { practice: "ja", meaning: "vi" }),
    mk("d", { practice: "ja", meaning: "zh" }),
  ]);
  assert.deepEqual(pairs, [
    { practice: "en", meaning: "vi" },
    { practice: "ja", meaning: "vi" },
    { practice: "ja", meaning: "zh" },
  ]);
});

test("en-first without Vietnamese never speaks Vietnamese even when speakVi is on", () => {
  const steps = stepsForPair(pair("I would like a cup of coffee.", ""), 0, 1, "en-first", true);
  assert.deepEqual(shape(steps), [
    ["prompt", "en-US", 5300, true],
    ["reveal", "en-US", 0, false],
  ]);
});

test("the prompt text is the line just heard in each order", () => {
  const full = pair("I would like a cup of coffee.", "Tôi muốn một tách cà phê.");
  assert.equal(promptTextForPair(full, "vi-first"), "Tôi muốn một tách cà phê.");
  assert.equal(promptTextForPair(full, "en-first"), "I would like a cup of coffee.");
  assert.equal(promptTextForPair(pair("I would like a cup of coffee.", ""), "vi-first"), "I would like a cup of coffee.");
});

import { chunksForSpeech } from "./sentences.ts";
import { neighbourPauseScale } from "./lessons.ts";

test("chunksForSpeech splits a >22-word sentence without clause marks into word chunks", () => {
  const long = Array.from({ length: 30 }, (_, i) => `word${i + 1}`).join(" ") + ".";
  const chunks = chunksForSpeech(long);
  // ADR 0134: splitLongSentence now cuts mark-less run-ons at a word boundary (<=22 words
  // each), so chunksForSpeech returns those pieces instead of ~10-word chunks.
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) assert.ok(chunk.trim().split(/\s+/).length <= 22, chunk);
  assert.equal(chunks.join(" ").split(/\s+/).length, 30);
});

test("chunksForSpeech keeps short sentences whole and splits claused long ones", () => {
  assert.deepEqual(chunksForSpeech("Hello there."), ["Hello there."]);
  const claused = `${Array.from({ length: 12 }, (_, i) => `a${i}`).join(" ")}, and ${Array.from({ length: 12 }, (_, i) => `b${i}`).join(" ")}.`;
  assert.ok(chunksForSpeech(claused).length > 1);
});

test("neighbourPauseScale steps between presets and clamps", () => {
  assert.equal(neighbourPauseScale(0.7, 1), 1.1);
  assert.equal(neighbourPauseScale(1.8, 1), 1.8);
  assert.equal(neighbourPauseScale(0.7, -1), 0.7);
});

test("a stored lesson accepts a resume playPhase and rejects bogus values", () => {
  const base = { version: 1, lessons: [{ id: "l1", title: "T", createdAt: "", completed: false, currentIndex: 0, playPhase: "speak", pairs: [{ id: "p1", english: "Hi.", vietnamese: "", difficult: false }] }] };
  assert.equal(isLessonStore(base), true);
  assert.equal(isLessonStore({ ...base, lessons: [{ ...base.lessons[0], playPhase: "bogus" }] }), false);
});

test("ADR 0066: lastListenedAt is optional, must be a parseable date when present", () => {
  const base = { id: "l1", title: "T", createdAt: "2026-12-05T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [] };
  assert.equal(isLessonStore({ version: 1, lessons: [base] }), true, "absent (legacy store) loads");
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, lastListenedAt: "2026-12-09T08:00:00.000Z" }] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, lastListenedAt: "not-a-date" }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, lastListenedAt: 123 }] }), false);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, lastListenedAt: "" }] }), false);
});

test("ADR 0066: byLastListenedDesc puts most-recently listened first, legacy lessons keep reversed store order", () => {
  const mk = (id, lastListenedAt) => ({ id, title: id, createdAt: "2026-01-01T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [], ...(lastListenedAt ? { lastListenedAt } : {}) });
  const input = [mk("old-legacy"), mk("listened-older", "2026-12-01T00:00:00.000Z"), mk("new-legacy"), mk("listened-newest", "2026-12-09T00:00:00.000Z")];
  assert.deepEqual(byLastListenedDesc(input).map((l) => l.id), ["listened-newest", "listened-older", "new-legacy", "old-legacy"]);
  assert.deepEqual(input.map((l) => l.id), ["old-legacy", "listened-older", "new-legacy", "listened-newest"], "does not mutate input");
  assert.deepEqual(byLastListenedDesc([mk("a"), mk("b"), mk("c")]).map((l) => l.id), ["c", "b", "a"]);
});

test("ADR 0074: only the practice-language sentence step may play a recorded clip", () => {
  const p = pair("Hello there.", "Chào bạn.");
  const viFirst = stepsForPair(p, 0, 1, "vi-first", false);
  assert.deepEqual(viFirst.map((step) => stepIsPracticeSentence(step, p)), [false, true, true, false]);
  const enFirst = stepsForPair(p, 0, 1, "en-first", true);
  assert.deepEqual(enFirst.map((step) => stepIsPracticeSentence(step, p)), [true, false, false]);
});

test("ADR 0074: editing english drops the clip, editing vietnamese keeps it", () => {
  const p = { ...pair("Hello there.", "Chào bạn."), clip: { startMs: 100, endMs: 900 }, stats: { attempts: 2, best: 80, last: 80 } };
  const en = editPairText(p, "english", "Hello again.");
  assert.equal(en.clip, undefined);
  assert.equal(en.stats, undefined);
  const vi = editPairText(p, "vietnamese", "Chào lại.");
  assert.deepEqual(vi.clip, { startMs: 100, endMs: 900 });
  assert.equal(vi.stats, undefined);
  assert.equal(editPairText(p, "english", p.english), p, "unchanged text keeps the pair untouched");
});

test("buildHighlightSpans: plain text / empty inputs yield no spans", () => {
  assert.deepEqual(buildHighlightSpans("Hello world.", {}), []);
  assert.deepEqual(buildHighlightSpans("Hello world.", { highlightWords: [] }), []);
  assert.deepEqual(buildHighlightSpans("", { highlightWords: ["Hello"] }), []);
  assert.deepEqual(buildHighlightSpans(null, { highlightWords: ["Hello"] }), []);
  assert.deepEqual(buildHighlightSpans(undefined, null), []);
});

test("buildHighlightSpans: case-insensitive match, all occurrences, original casing kept", () => {
  assert.deepEqual(buildHighlightSpans("Hello hello HELLO", { highlightWords: ["hello"] }), [
    { startChar: 0, endChar: 5, text: "Hello", word: "hello", source: "highlightWord" },
    { startChar: 6, endChar: 11, text: "hello", word: "hello", source: "highlightWord" },
    { startChar: 12, endChar: 17, text: "HELLO", word: "hello", source: "highlightWord" },
  ]);
});

test("buildHighlightSpans: multi-word phrase matches as one span", () => {
  assert.deepEqual(buildHighlightSpans("I would like a cup of coffee.", { highlightWords: ["would like"] }), [
    { startChar: 2, endChar: 12, text: "would like", word: "would like", source: "highlightWord" },
  ]);
});

test("buildHighlightSpans: regex-special characters are literal", () => {
  const text = "Learn C++ and a.b (really).";
  assert.deepEqual(buildHighlightSpans(text, { highlightWords: ["C++", "a.b", "(really)"] }).map((x) => x.text), ["C++", "a.b", "(really)"]);
  // "." must not act as a wildcard: "a.b" needs the literal dot.
  assert.deepEqual(buildHighlightSpans("acb a.b", { highlightWords: ["a.b"] }).map((x) => x.text), ["a.b"]);
});

test("buildHighlightSpans: missing words are skipped without throwing", () => {
  assert.deepEqual(buildHighlightSpans("Hello world.", { highlightWords: ["absent", "world", ""] }).map((x) => x.text), ["world"]);
});

test("buildHighlightSpans: valid tokens override highlightWords; invalid tokens dropped", () => {
  const text = "Hello world.";
  const spans = buildHighlightSpans(text, {
    highlightWords: ["Hello"],
    tokens: [
      { text: "world", startChar: 6, endChar: 11 },
      { text: "Hello", startChar: 0, endChar: 99 }, // out of range -> dropped
      { text: "nope", startChar: 0, endChar: 5 }, // slice mismatch -> dropped
      { text: "world", startChar: 6, endChar: 11 }, // duplicate -> merged
    ],
  });
  assert.deepEqual(spans, [{ startChar: 6, endChar: 11, text: "world", word: "world", source: "token" }]);
});

test("buildHighlightSpans: no valid tokens falls back to highlightWords", () => {
  const spans = buildHighlightSpans("Hello world.", {
    highlightWords: ["Hello"],
    tokens: [{ text: "Hello", startChar: -1, endChar: 5 }, { text: "world", startChar: 6, endChar: 6 }],
  });
  assert.deepEqual(spans.map((x) => [x.text, x.source]), [["Hello", "highlightWord"]]);
});

test("buildHighlightSpans: out-of-range / malformed spans never throw and yield nothing", () => {
  for (const token of [
    { text: "Hello", startChar: 0, endChar: 6 },
    { text: "Hello", startChar: 5, endChar: 0 },
    { text: "Hello", startChar: 0.5, endChar: 5 },
    { text: "", startChar: 0, endChar: 0 },
  ]) {
    assert.deepEqual(buildHighlightSpans("Hello", { tokens: [token] }), []);
  }
});

test("buildHighlightSpans: overlapping spans merged and sorted deterministically", () => {
  const spans = buildHighlightSpans("abcdef", { highlightWords: ["cde", "abc", "bcd"] });
  assert.deepEqual(spans, [{ startChar: 0, endChar: 5, text: "abcde", word: "abc", source: "highlightWord" }]);
  assert.deepEqual(buildHighlightSpans("abcdef", { highlightWords: ["bcd", "abc", "cde"] }), spans);
});

test("target-language highlights use the same literal matcher and remain optional in stored JSON", () => {
  const base = { id: "l1", title: "T", createdAt: "2026-12-05T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [{ id: "p1", english: "Hello.", vietnamese: "Xin chào.", difficult: false }] };
  assert.equal(isLessonStore({ version: 1, lessons: [base] }), true);
  const withTarget = { ...base, pairs: [{ ...base.pairs[0], targetHighlightWords: ["chào"] }] };
  assert.equal(isLessonStore({ version: 1, lessons: [withTarget] }), true);
  assert.equal(isLessonStore({ version: 1, lessons: [{ ...base, pairs: [{ ...base.pairs[0], targetHighlightWords: [42] }] }] }), false);
  assert.deepEqual(buildHighlightSpans("Tôi muốn MỘT TÁCH cà phê.", { highlightWords: ["một tách"] }).map((span) => span.text), ["MỘT TÁCH"]);
});

test("applyLatestTally: re-speak replaces first attempt, counts sentence once (loop/replay)", () => {
  const m = new Map();
  assert.deepEqual(applyLatestTally(m, "l:p1", false), { correct: 0, total: 1 });
  assert.deepEqual(applyLatestTally(m, "l:p1", true), { correct: 1, total: 1 });
  assert.deepEqual(applyLatestTally(m, "l:p2", false), { correct: 1, total: 2 });
  assert.deepEqual(applyLatestTally(m, "l:p2", true), { correct: 2, total: 2 });
});

test("lessonVisualPair prefers the current visual sentence and falls back to the first visual sentence", () => {
  const first = { ...pair("First.", "Đầu."), id: "first", imageUrl: "/first.png" };
  const plain = { ...pair("Plain.", "Thường."), id: "plain" };
  const current = { ...pair("Current.", "Hiện tại."), id: "current", visualRef: "current-photo" };
  const lesson = { id: "lesson", title: "Lesson", createdAt: "", currentIndex: 2, completed: false, pairs: [first, plain, current] };
  assert.equal(lessonVisualPair(lesson), current);
  assert.equal(lessonVisualPair({ ...lesson, currentIndex: 1 }), first);
  assert.equal(lessonVisualPair({ ...lesson, pairs: [plain] }), undefined);
  assert.equal(lessonVisualPair({ ...lesson, pairs: [{ ...plain, visualRef: "   " }] }), undefined);
});

test("detectLessonJson: bare, whitespace and fenced lesson JSON detected; plain lines and non-lesson JSON are not", () => {
  const payload = JSON.stringify({ title: "Friends 16", sentences: [{ text: "Hi.", translation: "Chào." }] });
  assert.equal(detectLessonJson(payload), payload);
  assert.equal(detectLessonJson("  \n" + payload), payload);
  assert.equal(detectLessonJson("```json\n" + payload + "\n```"), payload);
  assert.equal(detectLessonJson("Hello world.\nGoodbye. | Tạm biệt."), null);
  assert.equal(detectLessonJson('{"foo":1}'), null);
  assert.equal(detectLessonJson('{"sentences":[]}'), null);
  assert.equal(detectLessonJson("{not json"), null);
});

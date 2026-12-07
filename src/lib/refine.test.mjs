import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkTexts, clipsForRefined, readRefinedItems, readRefineMode, readStripFillers } from "./refine-core.ts";
import { splitLongSentence, toTimedSentences } from "./sentences.ts";

test("mode defaults to no-AI and fillers to stripped when nothing is stored", () => {
  assert.equal(readRefineMode(), "no-AI");
  assert.equal(readStripFillers(), true);
});

test("a run-on piece is cut near the middle at a clause boundary", () => {
  const long = "we discussed the roadmap for the next quarter in detail, and everyone agreed that the launch date should move to march because the testing team needs more time";
  const pieces = splitLongSentence(long);
  assert.ok(pieces.length >= 2);
  for (const piece of pieces) assert.ok(piece.trim().split(/\s+/).length <= 22, piece);
  assert.match(pieces[0], /^We discussed the roadmap/);
  assert.match(pieces.join(" "), /launch date should move to march/);
  assert.match(pieces[pieces.length - 1], /\.$/);
});

test("pieces at or under the limit, and pieces without a boundary, stay whole", () => {
  assert.deepEqual(splitLongSentence("Short one."), ["Short one."]);
  const oneClause = Array.from({ length: 30 }, (_, i) => `word${i}`).join(" ");
  assert.deepEqual(splitLongSentence(oneClause), [oneClause]);
});

test("timed sentences split long segments and keep increasing spans", () => {
  const long = "so the business uit session covered the mba findings and the elt rollout plan in one long breath that never paused for punctuation at all";
  const [sentence] = [toTimedSentences([{ text: long, atMs: 30000 }], 30000)];
  assert.ok(sentence.length >= 2);
  assert.equal(sentence[0].startMs, 0);
  for (let i = 1; i < sentence.length; i += 1) assert.ok(sentence[i].startMs >= sentence[i - 1].startMs);
  assert.ok(sentence[sentence.length - 1].endMs <= 30000);
});

test("chunking keeps lines whole, in order, under the char cap", () => {
  const texts = ["a".repeat(10), "b".repeat(10), "c".repeat(10), "d".repeat(10)];
  const chunks = chunkTexts(texts, 25);
  assert.deepEqual(chunks.map((chunk) => [chunk.from, chunk.to]), [[0, 2], [2, 4]]);
  assert.deepEqual(chunks.flatMap((chunk) => chunk.texts), texts);
  assert.deepEqual(chunkTexts([], 25), []);
});

test("refined items keep only lines with practice text, fields trimmed and capped", () => {
  const items = readRefinedItems({
    items: [
      { en: "  We need UAT. ", vi: " Cần kiểm thử UAT. ", extra: 1 },
      { en: "", vi: "bỏ" },
      { en: "x".repeat(900), vi: 42 },
      { vi: "no en" },
      "junk",
    ],
  });
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], { en: "We need UAT.", vi: "Cần kiểm thử UAT." });
  assert.equal(items[1].en.length, 500);
  assert.equal(items[1].vi, "");
  assert.deepEqual(readRefinedItems(null), []);
  assert.deepEqual(readRefinedItems({ items: "no" }), []);
});

test("clips follow refined lines by word position when lines are re-split", () => {
  const source = [
    { text: "one two three four", startMs: 0, endMs: 4000 },
    { text: "five six seven eight", startMs: 4000, endMs: 8000 },
  ];
  // Same words, re-split 3 + 5: first clip stays in span 1, second crosses into span 2.
  const clips = clipsForRefined(source, ["one two three", "four five six seven eight"]);
  assert.deepEqual(clips[0], { startMs: 0, endMs: 3000 });
  assert.equal(clips[1].startMs, 3000);
  assert.equal(clips[1].endMs, 8000);
  // One merged line covers the whole recording.
  assert.deepEqual(clipsForRefined(source, ["one two three four five six seven eight"]), [{ startMs: 0, endMs: 8000 }]);
  assert.deepEqual(clipsForRefined([], ["x"]), [undefined]);
});

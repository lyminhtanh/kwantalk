import assert from "node:assert/strict";
import { test } from "node:test";
import { scoreAttempt, words } from "./score.ts";

test("ignores case, punctuation and curly apostrophes", () => {
  assert.deepEqual(words("Don’t worry, it’s FINE!"), ["don't", "worry", "it's", "fine"]);
  const result = scoreAttempt("I would like a cup of coffee.", "i would like a cup of coffee");
  assert.equal(result.level, "correct");
  assert.equal(result.score, 1);
});

test("counts words in order and marks the missed ones", () => {
  const result = scoreAttempt("Could I see the menu please", "could i see menu");
  assert.equal(result.score, 4 / 6);
  assert.equal(result.level, "close");
  assert.deepEqual(result.marks.filter((mark) => !mark.ok).map((mark) => mark.word), ["the", "please"]);
});

test("words in the wrong order do not all count", () => {
  const result = scoreAttempt("see you soon", "soon you see");
  assert.equal(result.score, 1 / 3);
  assert.equal(result.level, "wrong");
});

test("extra heard words do not lower the score, silence is its own level", () => {
  assert.equal(scoreAttempt("good morning", "well good morning everyone").score, 1);
  const silent = scoreAttempt("good morning", "   ");
  assert.equal(silent.level, "silent");
  assert.equal(silent.score, 0);
  assert.equal(scoreAttempt("good morning", "...").level, "silent");
});

test("thresholds are 90 and 60 percent", () => {
  const nine = scoreAttempt("a b c d e f g h i j", "a b c d e f g h i");
  assert.equal(nine.level, "correct");
  const six = scoreAttempt("a b c d e f g h i j", "a b c d e f");
  assert.equal(six.level, "close");
  const five = scoreAttempt("a b c d e f g h i j", "a b c d e");
  assert.equal(five.level, "wrong");
});

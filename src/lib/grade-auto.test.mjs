import { test } from "node:test";
import assert from "node:assert/strict";
import { autoGradeForLastAttempt, frozenCountdown, frozenRemainingMs, resumedWindow } from "./grade-auto.ts";
import { scoreAttempt } from "./score.ts";

const attempt = (score, level = "correct") => ({ score, level, heard: "x", marks: [] });

test("auto-grade: score >= 0.90 is Ổn (true)", () => {
  assert.equal(autoGradeForLastAttempt(attempt(0.9)), true);
  assert.equal(autoGradeForLastAttempt(attempt(0.95)), true);
  assert.equal(autoGradeForLastAttempt(attempt(1)), true);
});

test("auto-grade: score < 0.90 is Chưa ổn (false)", () => {
  assert.equal(autoGradeForLastAttempt(attempt(0.89, "close")), false);
  assert.equal(autoGradeForLastAttempt(attempt(0.6, "close")), false);
  assert.equal(autoGradeForLastAttempt(attempt(0.2, "wrong")), false);
});

test("auto-grade: silent or no attempt is Chưa ổn (false)", () => {
  assert.equal(autoGradeForLastAttempt(scoreAttempt("hello world", "")), false);
  assert.equal(autoGradeForLastAttempt(null), false);
  assert.equal(autoGradeForLastAttempt({ score: 0, level: "silent", heard: "", marks: [] }), false);
});

test("pause holds the countdown: frozen remaining, resume re-bases the window", () => {
  const deadline = 10_000;
  const remaining = frozenRemainingMs(deadline, 4_000);
  assert.equal(remaining, 6_000);
  const w = resumedWindow(remaining, 60_000);
  assert.deepEqual(w, { startedAt: 60_000, deadlineAt: 66_000 });
  assert.equal(frozenRemainingMs(deadline, 99_000), 0);
});

test("frozenCountdown: held readout seconds + fraction", () => {
  assert.deepEqual(frozenCountdown(6000, 10000), { seconds: 6, fraction: 0.6 });
  assert.deepEqual(frozenCountdown(0, 10000), { seconds: 0, fraction: 0 });
  assert.deepEqual(frozenCountdown(500, 0), { seconds: 1, fraction: 0 });
});

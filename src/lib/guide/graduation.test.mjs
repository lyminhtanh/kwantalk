import assert from "node:assert/strict";
import { test } from "node:test";
import { GRADUATION_THRESHOLD, graduateNow, isGraduated, nextOwnQuestionCount, parseOwnQuestionCount } from "./graduation.ts";

test("one own question is not graduation, two is", () => {
  assert.equal(isGraduated(0), false);
  assert.equal(isGraduated(1), false);
  assert.equal(isGraduated(nextOwnQuestionCount(nextOwnQuestionCount(0))), true);
  assert.ok(GRADUATION_THRESHOLD >= 2);
});

test("manual graduation reaches the same persisted threshold immediately", () => {
  assert.equal(isGraduated(graduateNow(0)), true);
  assert.equal(graduateNow(0), GRADUATION_THRESHOLD);
  assert.equal(graduateNow(5), 5);
  assert.equal(parseOwnQuestionCount(String(graduateNow(0))), GRADUATION_THRESHOLD);
});

test("stored count parses safely", () => {
  assert.equal(parseOwnQuestionCount("2"), 2);
  assert.equal(parseOwnQuestionCount(null), 0);
  assert.equal(parseOwnQuestionCount("x"), 0);
  assert.equal(parseOwnQuestionCount("-3"), 0);
});

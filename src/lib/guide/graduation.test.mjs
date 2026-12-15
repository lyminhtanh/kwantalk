import assert from "node:assert/strict";
import { test } from "node:test";
import { GRADUATION_THRESHOLD, isGraduated, nextOwnQuestionCount, parseOwnQuestionCount } from "./graduation.ts";

test("one own question is not graduation, two is", () => {
  assert.equal(isGraduated(0), false);
  assert.equal(isGraduated(1), false);
  assert.equal(isGraduated(nextOwnQuestionCount(nextOwnQuestionCount(0))), true);
  assert.ok(GRADUATION_THRESHOLD >= 2);
});

test("stored count parses safely", () => {
  assert.equal(parseOwnQuestionCount("2"), 2);
  assert.equal(parseOwnQuestionCount(null), 0);
  assert.equal(parseOwnQuestionCount("x"), 0);
  assert.equal(parseOwnQuestionCount("-3"), 0);
});

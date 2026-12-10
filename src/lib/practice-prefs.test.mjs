import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeSessionSize, SESSION_SIZE, SESSION_SIZES } from "./review.ts";
import { readPracticePrefs, writePracticePrefs } from "./practice-prefs.ts";
import { t, tx } from "./i18n.ts";

test("session sizes are 5/10/20 with 10 as the unchanged default (ADR 0090)", () => {
  assert.deepEqual([...SESSION_SIZES], [5, 10, 20]);
  assert.equal(SESSION_SIZE, 10);
  assert.equal(normalizeSessionSize(5), 5);
  assert.equal(normalizeSessionSize(20), 20);
  for (const bad of [undefined, null, 7, 0, "20", NaN]) assert.equal(normalizeSessionSize(bad), 10);
});

test("practice prefs: absent/invalid reads 10, a written size round-trips (ADR 0090)", () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  try {
    assert.deepEqual(readPracticePrefs(), { sessionSize: 10 });
    writePracticePrefs({ sessionSize: 20 });
    assert.deepEqual(readPracticePrefs(), { sessionSize: 20 });
    writePracticePrefs({ sessionSize: 5 });
    assert.deepEqual(readPracticePrefs(), { sessionSize: 5 });
    store["kwankii.practice.v1"] = JSON.stringify({ sessionSize: 99 });
    assert.deepEqual(readPracticePrefs(), { sessionSize: 10 });
    store["kwankii.practice.v1"] = "{broken";
    assert.deepEqual(readPracticePrefs(), { sessionSize: 10 });
  } finally { delete globalThis.localStorage; }
});

test("session-size labels read clearly in vi and en (ADR 0090)", () => {
  // Plain words (ADR 0092): newcomers know "mỗi lần ôn", not "phiên ôn".
  assert.equal(t("vi", "practice.sessionSizeLabel"), "Số câu mỗi lần ôn");
  assert.equal(tx("vi", "practice.sessionSizeOption", { n: 20 }), "20 câu");
  assert.equal(t("en", "practice.sessionSizeLabel"), "Sentences per review round");
  assert.equal(tx("en", "practice.sessionSizeOption", { n: 5 }), "5 sentences");
  assert.ok(t("vi", "practice.sessionSizeHint").includes("lần ôn sau"));
  assert.ok(t("en", "practice.sessionSizeHint").includes("next review round"));
});

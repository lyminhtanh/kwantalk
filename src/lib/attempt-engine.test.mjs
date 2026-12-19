import { test } from "node:test";
import assert from "node:assert/strict";
import { createDeadline, createAttemptEngine } from "./attempt-engine.ts";

test("deadline: freeze keeps remaining budget, resume re-arms it on a new clock", () => {
  const d = createDeadline(10_000, 1_000); // startedAt=1000, total 10000
  assert.equal(d.deadlineAt, 11_000);
  const frozen = d.freeze(4_250); // 3250ms into window
  assert.equal(frozen.remainingMs, 6_750);
  assert.equal(frozen.seconds, 7);
  const resumed = d.resume(frozen.remainingMs, 20_000);
  assert.equal(resumed.startedAt, 20_000);
  assert.equal(resumed.deadlineAt, 26_750);
  assert.equal(d.remainingAt(23_000), 3_750);
});

test("expiry auto-grades from last non-silent attempt: >=0.90 ok, below not-ok, silent/none not-ok with notice", () => {
  const good = createAttemptEngine("I like apples");
  good.ingest({ kind: "heard", text: "I like apples" });
  assert.deepEqual(good.expire(), { source: "auto-expiry", ok: true, attempt: good.lastAttempt, notice: "auto-ok" });
  const weak = createAttemptEngine("I like apples");
  weak.ingest({ kind: "heard", text: "something else entirely" });
  assert.equal(weak.expire().ok, false);
  assert.equal(weak.expire().notice, "auto-no");
  const none = createAttemptEngine("I like apples");
  const r = none.expire();
  assert.equal(r.ok, false); assert.equal(r.notice, "auto-no-silent"); assert.equal(r.attempt, null);
  const silentFirst = createAttemptEngine("I like apples");
  silentFirst.ingest({ kind: "silent" });
  assert.equal(silentFirst.expire().notice, "auto-no-silent");
});

test("tap before expiry overrides auto-grade and resolution is stable", () => {
  const e = createAttemptEngine("I like apples");
  e.ingest({ kind: "heard", text: "I like apples" });
  const r = e.tap(false);
  assert.equal(r.source, "tap"); assert.equal(r.ok, false); assert.equal(r.notice, null);
  assert.equal(e.expire().ok, false); assert.equal(e.expire().source, "tap");
});

test("mic error falls back to self-grade for that Câu (no fabricated verdict)", () => {
  const e = createAttemptEngine("I like apples");
  e.ingest({ kind: "error" });
  const r = e.micError();
  assert.equal(r.source, "mic-error"); assert.equal(r.notice, "mic-fallback"); assert.equal(r.attempt, null);
});

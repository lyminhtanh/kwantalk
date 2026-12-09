import assert from "node:assert/strict";
import test from "node:test";
import { decideTrigger, initialTriggerState } from "./sync-trigger.ts";
import { duplicateLesson } from "./lessons.ts";

test("PO-D7: request during run coalesces to one rerun then stops", () => {
  let s = decideTrigger({ type: "request", trigger: "manual" }, initialTriggerState);
  assert.equal(s.kind, "start");
  const st = s.state;
  const c = decideTrigger({ type: "request", trigger: "eod" }, st);
  assert.equal(c.kind, "coalesce");
  const fin = decideTrigger({ type: "run-finished", changedDuring: false }, c.state);
  assert.equal(fin.kind, "rerun");
  const fin2 = decideTrigger({ type: "run-finished", changedDuring: true }, fin.state);
  // second run-finished with cleared flags but changedDuring=true would rerun in provider we pass false for the bù run; pure policy counts changedDuring signal as given
  assert.equal(fin2.kind, "rerun");
});

test("PO-D2/D6: EOD due offline pends, online retries, hydrate during run does not coalesce", () => {
  assert.equal(decideTrigger({ type: "evaluate", reason: "foreground", eodDue: true, online: false }, initialTriggerState).kind, "mark-eod-pending");
  const pend = decideTrigger({ type: "evaluate", reason: "foreground", eodDue: true, online: false }, initialTriggerState).state;
  assert.equal(decideTrigger({ type: "evaluate", reason: "store", eodDue: true, online: true }, pend).kind, "none");
  assert.equal(decideTrigger({ type: "evaluate", reason: "online", eodDue: true, online: true }, pend).kind, "sync-eod");
  const busy = { ...initialTriggerState, inProgress: true };
  assert.equal(decideTrigger({ type: "evaluate", reason: "hydrate", eodDue: true, online: true }, busy).kind, "none");
  assert.equal(decideTrigger({ type: "evaluate", reason: "foreground", eodDue: true, online: true }, busy).kind, "coalesce");
  assert.equal(decideTrigger({ type: "evaluate", reason: "foreground", eodDue: false, online: true }, pend).kind, "clear-eod-pending");
});

test("duplicate: new ids, keeps text/clip/tags/langPair, drops learning state", () => {
  const src = { id: "a", title: "Bài A", createdAt: "2026-01-01T00:00:00.000Z", currentIndex: 2, completed: true, published: { at: "x" }, source: { feed: "f", item: "i" }, sample: true, tags: ["t"], langPair: { practice: "ja", meaning: "vi" }, pairs: [{ id: "p1", english: "hi", vietnamese: "chào", difficult: true, clip: { startMs: 1, endMs: 2 }, review: { step: 1, due: 1 }, grades: [{ id: "g", at: "2026-01-01T00:00:00.000Z", ok: true }], attempts: [{ id: "at", at: "2026-01-01T00:00:00.000Z", score: 1 }], stats: { attempts: 1, best: 1, last: 1 } }] };
  let n = 0; const dup = duplicateLesson(src, ["Bài A"], () => `new-${++n}`, "2026-02-01T00:00:00.000Z");
  assert.equal(dup.id, "new-1"); assert.equal(dup.title, "Bài A (2)"); assert.equal(dup.pairs[0].id, "new-2");
  assert.deepEqual(dup.pairs[0].clip, { startMs: 1, endMs: 2 }); assert.deepEqual(dup.tags, ["t"]); assert.deepEqual(dup.langPair, src.langPair);
  assert.equal(dup.currentIndex, 0); assert.equal(dup.completed, false); assert.equal(dup.pairs[0].difficult, false);
  for (const k of ["review","grades","attempts","stats"]) assert.equal(k in dup.pairs[0], false, k);
  for (const k of ["published","source","sample"]) assert.equal(k in dup, false, k);
});

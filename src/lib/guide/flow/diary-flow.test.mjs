import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_DIARY_FLOW, runDiaryFlow } from "./diary-flow.ts";
import { matchDiaryIntent } from "./intents.ts";

test("diary, nhật ký and dòng thời gian open the diary flow", () => {
  assert.equal(matchDiaryIntent("nhật ký"), true);
  assert.equal(matchDiaryIntent("mở diary"), true);
  assert.equal(matchDiaryIntent("dòng thời gian học tập"), true);
  assert.equal(matchDiaryIntent("đồng bộ google drive"), false);
});

test("the diary flow toggles the saved preference only after a tap", async () => {
  const state = { enabled: false };
  const services = { isEnabled: () => state.enabled, setEnabled: (on) => { state.enabled = on; } };
  let next = await runDiaryFlow(INITIAL_DIARY_FLOW, { type: "START" }, services);
  assert.deepEqual([next.step, next.enabled], ["confirm", false]);
  next = await runDiaryFlow(next, { type: "TOGGLE" }, services);
  assert.deepEqual([next.step, next.enabled, state.enabled], ["done", true, true]);
  next = await runDiaryFlow({ ...INITIAL_DIARY_FLOW, step: "confirm", enabled: true }, { type: "TOGGLE" }, services);
  assert.deepEqual([next.step, next.enabled, state.enabled], ["done", false, false]);
  assert.deepEqual(await runDiaryFlow(next, { type: "CANCEL" }, services), INITIAL_DIARY_FLOW);
});

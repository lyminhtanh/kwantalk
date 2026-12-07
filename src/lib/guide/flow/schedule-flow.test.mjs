import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_SCHEDULE_FLOW, runScheduleFlow } from "./schedule-flow.ts";
import { matchScheduleIntent } from "./intents.ts";

test("lịch ôn and schedule open the schedule flow", () => {
  assert.equal(matchScheduleIntent("lịch ôn"), true);
  assert.equal(matchScheduleIntent("mở schedule"), true);
  assert.equal(matchScheduleIntent("đồng bộ google drive"), false);
});

test("the schedule flow toggles the saved preference only after a tap", async () => {
  const state = { enabled: false };
  const services = { isEnabled: () => state.enabled, setEnabled: (on) => { state.enabled = on; } };
  let next = await runScheduleFlow(INITIAL_SCHEDULE_FLOW, { type: "START" }, services);
  assert.deepEqual([next.step, next.enabled], ["confirm", false]);
  next = await runScheduleFlow(next, { type: "TOGGLE" }, services);
  assert.deepEqual([next.step, next.enabled, state.enabled], ["done", true, true]);
  next = await runScheduleFlow({ ...INITIAL_SCHEDULE_FLOW, step: "confirm", enabled: true }, { type: "TOGGLE" }, services);
  assert.deepEqual([next.step, next.enabled, state.enabled], ["done", false, false]);
  assert.deepEqual(await runScheduleFlow(next, { type: "CANCEL" }, services), INITIAL_SCHEDULE_FLOW);
});

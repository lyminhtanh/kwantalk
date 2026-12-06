import assert from "node:assert/strict";
import { test } from "node:test";
import { matchVaultIntent } from "./intents.ts";
import { loadVault, saveVault } from "./vault-storage.ts";
import { INITIAL_VAULT, runVault } from "./vault-flow.ts";

function fakes(enabled) {
  const state = { enabled };
  const calls = { set: [] };
  return {
    calls,
    services: {
      isEnabled: () => state.enabled,
      setEnabled: (on) => {
        calls.set.push(on);
        state.enabled = on;
      },
    },
  };
}

test("starting reads the current state and waits for a tap", async () => {
  const { services } = fakes(false);
  const s = await runVault(INITIAL_VAULT, { type: "START" }, services);
  assert.deepEqual([s.step, s.enabled], ["confirm", false]);
});

test("the tap flips the setting exactly once", async () => {
  const { calls, services } = fakes(false);
  const started = await runVault(INITIAL_VAULT, { type: "START" }, services);
  const done = await runVault(started, { type: "TOGGLE" }, services);
  assert.deepEqual(calls.set, [true]);
  assert.deepEqual([done.step, done.enabled], ["done", true]);

  const again = fakes(true);
  const startedOn = await runVault(INITIAL_VAULT, { type: "START" }, again.services);
  const off = await runVault(startedOn, { type: "TOGGLE" }, again.services);
  assert.deepEqual(again.calls.set, [false]);
  assert.deepEqual([off.step, off.enabled], ["done", false]);
});

test("toggling outside the confirm step does nothing", async () => {
  const { calls, services } = fakes(false);
  const s = await runVault(INITIAL_VAULT, { type: "TOGGLE" }, services);
  assert.deepEqual(s, INITIAL_VAULT);
  assert.deepEqual(calls.set, []);
});

test("cancel returns to idle without touching the setting", async () => {
  const { calls, services } = fakes(true);
  const started = await runVault(INITIAL_VAULT, { type: "START" }, services);
  const s = await runVault(started, { type: "CANCEL" }, services);
  assert.deepEqual(s, INITIAL_VAULT);
  assert.deepEqual(calls.set, []);
});

test("a message about vaults is recognised, other questions are not", () => {
  assert.equal(matchVaultIntent("bật ngăn bài"), true);
  assert.equal(matchVaultIntent("tôi muốn học nhiều ngôn ngữ"), true);
  assert.equal(matchVaultIntent("enable multi vault"), true);
  assert.equal(matchVaultIntent("cài giọng đám mây"), false);
  assert.equal(matchVaultIntent("đăng bài này"), false);
});

test("saved state round-trips and damaged state starts over", () => {
  const state = { v: 1, step: "confirm", enabled: true, error: "" };
  assert.deepEqual(loadVault(saveVault(state)).state, state);
  assert.equal(loadVault("nonsense").reset, true);
  assert.deepEqual(loadVault(null).state, INITIAL_VAULT);
});

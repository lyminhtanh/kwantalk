import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_DRIVE, runDrive } from "./drive-flow.ts";
import { matchDriveSyncIntent } from "./intents.ts";

function fakeServices(overrides = {}) {
  const calls = [];
  return {
    calls,
    configured: () => true,
    originSupported: () => true,
    active: () => ({ enabled: false, email: "" }),
    signIn: async () => { calls.push("signIn"); return "me@gmail.com"; },
    enable: async (email) => { calls.push(`enable:${email}`); },
    syncNow: async () => { calls.push("syncNow"); },
    ...overrides,
  };
}

test("a generic sync message asks which route, a Drive message goes straight to confirm", async () => {
  assert.equal(matchDriveSyncIntent("đồng bộ"), "generic");
  assert.equal(matchDriveSyncIntent("bật đồng bộ thiết bị"), "generic");
  assert.equal(matchDriveSyncIntent("Làm sao đồng bộ bài sang máy khác?"), null);
  assert.equal(matchDriveSyncIntent("đồng bộ google drive"), "drive");
  assert.equal(matchDriveSyncIntent("Làm sao chuyển bài sang máy khác?"), null);
  const generic = await runDrive(INITIAL_DRIVE, { type: "START" }, fakeServices());
  assert.equal(generic.step, "choose");
  const direct = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, fakeServices());
  assert.equal(direct.step, "confirm");
});

test("choosing Cloudflare finishes with guidance and never signs in", async () => {
  const services = fakeServices();
  let state = await runDrive(INITIAL_DRIVE, { type: "START" }, services);
  state = await runDrive(state, { type: "CHOOSE_CLOUDFLARE" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.viaCloudflare, true);
  assert.deepEqual(services.calls, []);
});

test("connect signs in once and enables Drive with the account email", async () => {
  const services = fakeServices();
  let state = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, services);
  state = await runDrive(state, { type: "CONNECT" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.enabled, true);
  assert.equal(state.email, "me@gmail.com");
  assert.deepEqual(services.calls, ["signIn", "enable:me@gmail.com"]);
});

test("missing configuration or an unsupported origin fails before sign-in", async () => {
  const unconfigured = fakeServices({ configured: () => false, signIn: async () => { throw new Error("must not run"); } });
  let state = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, unconfigured);
  state = await runDrive(state, { type: "CONNECT" }, unconfigured);
  assert.equal(state.step, "failed");
  assert.match(state.error, /chưa được cấu hình/);

  const preview = fakeServices({ originSupported: () => false, signIn: async () => { throw new Error("must not run"); } });
  state = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, preview);
  state = await runDrive(state, { type: "CONNECT" }, preview);
  assert.equal(state.step, "failed");
  assert.match(state.error, /domain chính/);
});

test("already active Drive syncs now instead of connecting again", async () => {
  const services = fakeServices({ active: () => ({ enabled: true, email: "me@gmail.com" }) });
  let state = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, services);
  assert.equal(state.enabled, true);
  state = await runDrive(state, { type: "SYNC_NOW" }, services);
  assert.equal(state.step, "done");
  assert.deepEqual(services.calls, ["syncNow"]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_DRIVE, runDrive } from "./drive-flow.ts";
import { matchDeviceTransferIntent, matchDriveSyncIntent } from "../flow/intents.ts";

function fakeServices(overrides = {}) {
  const calls = [];
  return {
    calls,
    configured: () => true,
    originSupported: () => true,
    active: () => ({ enabled: false, email: "" }),
    signIn: async () => { calls.push("signIn"); return "me@gmail.com"; },
    enable: async (email) => { calls.push(`enable:${email}`); },
    syncNow: async () => { calls.push("syncNow"); return true; },
    ...overrides,
  };
}

test("a generic sync message asks which route, a Drive message goes straight to confirm", async () => {
  assert.equal(matchDriveSyncIntent("đồng bộ"), "generic");
  assert.equal(matchDriveSyncIntent("bật đồng bộ thiết bị"), "generic");
  assert.equal(matchDriveSyncIntent("Làm sao đồng bộ bài sang máy khác?"), null);
  assert.equal(matchDriveSyncIntent("đồng bộ google drive"), "drive");
  assert.equal(matchDriveSyncIntent("Làm sao chuyển bài sang máy khác?"), null);
  assert.equal(matchDeviceTransferIntent("Làm sao chuyển bài sang thiết bị khác?"), true);
  assert.equal(matchDeviceTransferIntent("Làm sao chuyển bài sang máy khác?"), true);
  assert.equal(matchDeviceTransferIntent("move lessons to another device"), true);
  assert.equal(matchDeviceTransferIntent("chuyển bài này sang tiếng Anh"), false);
  assert.equal(matchDeviceTransferIntent("Ôn câu khó là gì?"), false);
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

test("connect signs in once, enables Drive, then syncs once before done (PO-D1)", async () => {
  const services = fakeServices();
  let state = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, services);
  state = await runDrive(state, { type: "CONNECT" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.enabled, true);
  assert.equal(state.email, "me@gmail.com");
  assert.deepEqual(services.calls, ["signIn", "enable:me@gmail.com", "syncNow"]);
});

test("a failed sync right after the grant stays enabled and retry syncs without signing in again (PO-D1)", async () => {
  let syncs = 0;
  let activeNow = false;
  const services = fakeServices({
    syncNow: async () => { syncs += 1; return syncs > 1; },
    enable: async (email) => { activeNow = true; services.calls.push(`enable:${email}`); },
    active: () => ({ enabled: activeNow, email: activeNow ? "me@gmail.com" : "" }),
  });
  let state = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, services);
  state = await runDrive(state, { type: "CONNECT" }, services);
  assert.equal(state.step, "failed");
  assert.equal(state.enabled, true);
  assert.equal(state.email, "me@gmail.com");
  state = await runDrive(state, { type: "RETRY" }, services);
  assert.equal(state.step, "done");
  assert.deepEqual(services.calls, ["signIn", "enable:me@gmail.com"]);
  assert.equal(syncs, 2);
});

test("a cancelled sign-in never enables Drive or syncs (PO-D1)", async () => {
  const services = fakeServices({ signIn: async () => { throw new Error("Cần đăng nhập lại Google để đồng bộ Drive."); } });
  let state = await runDrive(INITIAL_DRIVE, { type: "START_DRIVE" }, services);
  state = await runDrive(state, { type: "CONNECT" }, services);
  assert.equal(state.step, "failed");
  assert.equal(state.enabled, false);
  assert.deepEqual(services.calls, []);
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

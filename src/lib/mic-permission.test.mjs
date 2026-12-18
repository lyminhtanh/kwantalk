import assert from "node:assert/strict";
import { test } from "node:test";
import { micPermissionAllowsListening, queryMicPermission, requestMicPermission } from "./mic-permission.ts";

async function withNavigator(value, run) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value, configurable: true, writable: true });
  try {
    await run();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
    else delete globalThis.navigator;
  }
}

test("mic permission allows granted and unknown states, but gates prompt and denied", () => {
  assert.equal(micPermissionAllowsListening("granted"), true);
  assert.equal(micPermissionAllowsListening("unknown"), true);
  assert.equal(micPermissionAllowsListening("prompt"), false);
  assert.equal(micPermissionAllowsListening("denied"), false);
});

test("queryMicPermission reads the browser state and falls back to unknown", async () => {
  await withNavigator({ permissions: { query: async () => ({ state: "granted" }) } }, async () => {
    assert.equal(await queryMicPermission(), "granted");
  });
  await withNavigator({ permissions: { query: async () => ({ state: "prompt" }) } }, async () => {
    assert.equal(await queryMicPermission(), "prompt");
  });
  await withNavigator({}, async () => {
    assert.equal(await queryMicPermission(), "unknown");
  });
  await withNavigator({ permissions: { query: async () => { throw new Error("unsupported"); } } }, async () => {
    assert.equal(await queryMicPermission(), "unknown");
  });
  await withNavigator(undefined, async () => {
    assert.equal(await queryMicPermission(), "unknown");
  });
});

test("requestMicPermission stops every track after a grant", async () => {
  let stopped = 0;
  const stream = { getTracks: () => [{ stop: () => { stopped += 1; } }, { stop: () => { stopped += 1; } }] };
  await withNavigator({ mediaDevices: { getUserMedia: async (constraints) => {
    assert.deepEqual(constraints, { audio: true });
    return stream;
  } } }, async () => {
    assert.equal(await requestMicPermission(), true);
    assert.equal(stopped, 2);
  });
});

test("requestMicPermission returns false when unavailable or denied", async () => {
  await withNavigator({}, async () => {
    assert.equal(await requestMicPermission(), false);
  });
  await withNavigator({ mediaDevices: { getUserMedia: async () => { throw new Error("denied"); } } }, async () => {
    assert.equal(await requestMicPermission(), false);
  });
  await withNavigator(undefined, async () => {
    assert.equal(await requestMicPermission(), false);
  });
});

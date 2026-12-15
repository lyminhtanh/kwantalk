import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyPlaybackError, PLAYBACK_FAIL_I18N_KEY } from "./playback-error.ts";

test("browser TTS network code maps to network", () => {
  assert.equal(classifyPlaybackError(new Error("speech failed: network"), true), "network");
});
test("offline maps to network even for unknown errors", () => {
  assert.equal(classifyPlaybackError(new Error("cloud audio failed"), false), "network");
  assert.equal(classifyPlaybackError(new TypeError("Failed to fetch"), true), "network");
});
test("cloud audio decode failure online maps to audio", () => {
  assert.equal(classifyPlaybackError(new Error("cloud audio failed"), true), "audio");
});
test("local speech failure maps to speech", () => {
  assert.equal(classifyPlaybackError(new Error("speech failed: not-allowed"), true), "speech");
  assert.equal(classifyPlaybackError(new Error("speech timed out"), true), "speech");
});
test("unknown maps to generic and cancelled stays generic", () => {
  assert.equal(classifyPlaybackError(new Error("???"), true), "generic");
  assert.equal(classifyPlaybackError(new Error("cancelled"), true), "generic");
  assert.equal(classifyPlaybackError(undefined, true), "generic");
});
test("every kind has a distinct i18n key", () => {
  const keys = Object.values(PLAYBACK_FAIL_I18N_KEY);
  assert.equal(new Set(keys).size, keys.length);
});

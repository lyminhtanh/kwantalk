import assert from "node:assert/strict";
import { test } from "node:test";
import { ClipMissError, speakWithFallback } from "./engine.ts";
import { ENGINES, registerEngine, unregisterEngine } from "./index.ts";

function fakeEngine(id, speak) {
  const calls = [];
  return {
    id,
    label: id,
    calls,
    supports: (lang) => lang.startsWith("en"),
    async listVoices() {
      return [];
    },
    async speak(text) {
      calls.push(text);
      if (speak) await speak(text);
    },
    cancel() {},
  };
}

const options = { lang: "en", rate: 1 };

test("cloud off: only the browser engine runs", async () => {
  const browser = fakeEngine("browser");
  await speakWithFallback([browser], "hello", options);
  assert.deepEqual(browser.calls, ["hello"]);
});

test("cloud on: the cloud engine runs before the browser", async () => {
  const cloud = fakeEngine("cloud");
  const browser = fakeEngine("browser");
  await speakWithFallback([cloud, browser], "hello", options);
  assert.deepEqual(cloud.calls, ["hello"]);
  assert.deepEqual(browser.calls, []);
});

test("a clip miss falls back from cloud to browser and reports the fallback", async () => {
  const cloud = fakeEngine("cloud", () => {
    throw new ClipMissError();
  });
  const browser = fakeEngine("browser");
  const fallbacks = [];
  await speakWithFallback([cloud, browser], "hello", options, () => true, (failed, next, error) => {
    fallbacks.push({ failed: failed.id, next: next.id, clipMiss: error instanceof ClipMissError });
  });
  assert.deepEqual(browser.calls, ["hello"]);
  assert.deepEqual(fallbacks, [{ failed: "cloud", next: "browser", clipMiss: true }]);
});

test("registering puts a package engine ahead of the browser; unregister removes it", () => {
  const cloud = fakeEngine("cloud");
  try {
    assert.deepEqual(ENGINES.map((engine) => engine.id), ["browser"]);
    registerEngine(cloud);
    assert.deepEqual(ENGINES.map((engine) => engine.id), ["cloud", "browser"]);
    unregisterEngine("cloud");
    assert.deepEqual(ENGINES.map((engine) => engine.id), ["browser"]);
  } finally {
    unregisterEngine("cloud");
  }
});

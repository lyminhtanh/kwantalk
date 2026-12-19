import assert from "node:assert/strict";
import { test } from "node:test";
import { ClipMissError, speakChunksPinned, speakWithFallback } from "./engine.ts";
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

test("fallback notice: first fallback in a session notifies, repeats do not (ADR 0087)", async () => {
  // Reason: PR131's fallback chain (voices wait/remap/watchdog) silently switched
  // voices; the learner heard an unfamiliar voice with no explanation. The notice
  // must fire once per transition, not once per sentence/chunk.
  const cloud = fakeEngine("cloud", () => {
    throw new Error("quota");
  });
  const browser = fakeEngine("browser");
  // Mirrors providers.tsx notifyFallback: a session-lifetime boolean guard.
  let notified = false;
  const notices = [];
  const onFallback = (failed, next) => {
    if (notified) return;
    notified = true;
    notices.push(`${failed.id}->${next.id}`);
  };
  await speakWithFallback([cloud, browser], "one", options, () => true, onFallback);
  await speakWithFallback([cloud, browser], "two", options, () => true, onFallback);
  await speakWithFallback([cloud, browser], "three", options, () => true, onFallback);
  assert.deepEqual(notices, ["cloud->browser"]);
  assert.equal(notified, true);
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

test("ADR 0157: a throwing supports() counts as unsupported and a throwing onFallback does not abort the chain", async () => {
  const broken = fakeEngine("broken");
  broken.supports = () => { throw new Error("headless boom"); };
  const browser = fakeEngine("browser");
  await speakWithFallback([broken, browser], "hello", options);
  assert.deepEqual(browser.calls, ["hello"]);

  const failing = fakeEngine("failing", () => { throw new Error("quota"); });
  const next = fakeEngine("next");
  await speakWithFallback([failing, next], "hello", options, () => true, () => { throw new Error("notify boom"); });
  assert.deepEqual(next.calls, ["hello"]);
});

test("speakChunksPinned: engine list mutating mid-step does not switch engine/voice between chunks", async () => {
  const engines = [fakeEngine("browser")];
  const late = fakeEngine("cloud-late");
  const first = engines[0];
  first.speak = async (text) => { first.calls.push(text); engines.unshift(late); };
  await speakChunksPinned(engines, ["chunk one here", "chunk two here"], options);
  assert.deepEqual(first.calls, ["chunk one here", "chunk two here"]);
  assert.deepEqual(late.calls, []);
});

test("speakChunksPinned: pinned engine failing mid-step falls back once and stays on the new engine", async () => {
  let n = 0;
  const cloud = fakeEngine("cloud", () => { n += 1; if (n === 2) throw new Error("quota mid-step"); });
  const browser = fakeEngine("browser");
  await speakChunksPinned([cloud, browser], ["one two", "three four", "five six"], options);
  assert.deepEqual(cloud.calls, ["one two", "three four"]);
  assert.deepEqual(browser.calls, ["three four", "five six"]);
});

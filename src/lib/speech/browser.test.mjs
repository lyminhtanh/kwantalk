import assert from "node:assert/strict";
import { test } from "node:test";

// Minimal speechSynthesis mock: voices arrive asynchronously, like Chrome Android (ADR 0085).
function installMock({ hang = false } = {}) {
  const listeners = new Set();
  const state = { voices: [], spoken: [], cancelled: 0, waits: 0, resumed: 0 };
  const synth = {
    getVoices: () => state.voices,
    addEventListener: (_event, fn) => { state.waits += 1; listeners.add(fn); },
    removeEventListener: (_event, fn) => listeners.delete(fn),
    speak(utterance) {
      state.spoken.push(utterance);
      if (hang) return; // silent hang: neither onend nor onerror
      queueMicrotask(() => utterance.onend?.());
    },
    cancel() {
      state.cancelled += 1;
    },
    resume() { state.resumed += 1; },
  };
  globalThis.window = globalThis;
  globalThis.speechSynthesis = synth;
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  return {
    state,
    emitVoices(voices) {
      state.voices = voices;
      for (const fn of [...listeners]) fn();
    },
  };
}

const { loadVoices, pickBrowserVoice, utteranceWatchdogMs, VOICES_WAIT_MS } = await import("./browser.ts");
const voices = [
  { voiceURI: "greet-en", name: "Google US English", lang: "en-US" },
  { voiceURI: "greet-en-gb", name: "Google UK English", lang: "en-GB" },
  { voiceURI: "greet-vi", name: "Google Tiếng Việt", lang: "vi-VN" },
];

test("pickBrowserVoice: a stored voiceURI that no longer exists remaps to the same language", () => {
  assert.equal(pickBrowserVoice(voices, "browser:stale-uri", "en-US")?.voiceURI, "greet-en");
  assert.equal(pickBrowserVoice(voices, "browser:stale-uri", "en-GB")?.voiceURI, "greet-en-gb");
  assert.equal(pickBrowserVoice(voices, "browser:greet-vi", "vi-VN")?.voiceURI, "greet-vi");
  // No stored choice: still assign a same-language voice explicitly -- a
  // lang-only utterance is silently dropped/mis-voiced on cold Chrome Android.
  assert.equal(pickBrowserVoice(voices, undefined, "en")?.voiceURI, "greet-en");
  assert.equal(pickBrowserVoice(voices, undefined, "vi-VN")?.voiceURI, "greet-vi");
  assert.equal(pickBrowserVoice(voices, undefined, "fr-FR"), undefined);
});

test("utteranceWatchdogMs: at least 12s, scales with length/rate, capped at 60s", () => {
  assert.equal(utteranceWatchdogMs("hello world", 1), 12_000);
  assert.ok(utteranceWatchdogMs(Array(30).fill("word").join(" "), 1) > 12_000);
  assert.ok(utteranceWatchdogMs(Array(30).fill("word").join(" "), 2) < utteranceWatchdogMs(Array(30).fill("word").join(" "), 1));
  assert.equal(utteranceWatchdogMs(Array(1000).fill("word").join(" "), 0.5), 60_000);
});

test("loadVoices waits for voiceschanged instead of concluding empty on the first call", async () => {
  const mock = installMock();
  const pending = loadVoices(globalThis.speechSynthesis, 5_000);
  queueMicrotask(() => mock.emitVoices(voices));
  assert.deepEqual(await pending, voices);
});

test("loadVoices resolves empty after the timeout when no voices ever arrive", async () => {
  installMock();
  assert.deepEqual(await loadVoices(globalThis.speechSynthesis, 20), []);
  assert.ok(VOICES_WAIT_MS >= 3000);
});

test("browser speak waits for voices and assigns the remapped voice", async () => {
  const mock = installMock();
  const { browserEngine } = await import("./browser.ts");
  const pending = browserEngine.speak("hello", { lang: "en-US", rate: 1, voiceId: "browser:stale-uri" });
  queueMicrotask(() => mock.emitVoices(voices));
  await pending;
  assert.equal(mock.state.spoken.length, 1);
  assert.equal(mock.state.spoken[0].voice?.voiceURI, "greet-en");
});

test("browser speak waits only once per session: a second speak does not wait again once voices exist", async () => {
  const mock = installMock();
  const { browserEngine } = await import("./browser.ts");
  const first = browserEngine.speak("hello", { lang: "en-US", rate: 1, voiceId: "browser:stale-uri" });
  queueMicrotask(() => mock.emitVoices(voices));
  await first;
  const waitsAfterFirst = mock.state.waits;
  assert.equal(waitsAfterFirst, 1);
  // Even if getVoices() were to report empty again, the cached successful
  // wait is reused: no new voiceschanged wait is registered (ADR 0087).
  mock.state.voices = [];
  await browserEngine.speak("again", { lang: "en-US", rate: 1, voiceId: "browser:stale-uri" });
  assert.equal(mock.state.waits, waitsAfterFirst);
  assert.equal(mock.state.spoken.length, 2);
  assert.equal(mock.state.spoken[1].voice?.voiceURI, "greet-en");
});

test("loadVoices does not cache an empty timeout result, so a later call may wait again", async () => {
  const mock = installMock();
  const synth = globalThis.speechSynthesis;
  assert.deepEqual(await loadVoices(synth, 20), []);
  const pending = loadVoices(synth, 5_000);
  queueMicrotask(() => mock.emitVoices(voices));
  assert.deepEqual(await pending, voices);
});

test("browser speak rejects on a silent hang (watchdog) so fallback can downgrade", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const mock = installMock({ hang: true });
    mock.state.voices = voices;
    const { browserEngine } = await import("./browser.ts");
    const pending = browserEngine.speak("hello world", { lang: "en-US", rate: 1 });
    const assertion = assert.rejects(pending, /timed out/);
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(12_000);
    await assertion;
    assert.equal(mock.state.cancelled, 1);
  } finally {
    t.mock.timers.reset();
  }
});

test("ADR 0157: a speech backend that throws synchronously (broken headless) settles as failure, never a crash", async () => {
  installMock();
  const { browserEngine } = await import("./browser.ts");
  const throwing = {
    getVoices() { throw new Error("headless boom"); },
    addEventListener() { throw new Error("headless boom"); },
    removeEventListener() { throw new Error("headless boom"); },
    speak() { throw new Error("headless boom"); },
    cancel() { throw new Error("headless boom"); },
  };
  globalThis.speechSynthesis = throwing;
  // loadVoices resolves (empty) instead of throwing.
  assert.deepEqual(await loadVoices(throwing, 20), []);
  // speak rejects as a normal engine failure.
  await assert.rejects(browserEngine.speak("hello", { lang: "en-US", rate: 1 }), /headless boom/);
  // cancel is best-effort and does not throw.
  browserEngine.cancel();
  assert.equal(browserEngine.supports("en-US"), true);
});

test("ADR 0157: listVoices on a throwing backend resolves empty", async () => {
  const { browserEngine } = await import("./browser.ts");
  globalThis.speechSynthesis = {
    getVoices() { throw new Error("headless boom"); },
    addEventListener() { throw new Error("headless boom"); },
    removeEventListener() { throw new Error("headless boom"); },
    speak() { throw new Error("headless boom"); },
    cancel() { throw new Error("headless boom"); },
  };
  assert.deepEqual(await browserEngine.listVoices("en-US"), []);
});

test("browser speak resumes a paused synthesis before speaking (cold-start silent drop)", async () => {
  const mock = installMock();
  mock.state.voices = voices;
  const { browserEngine } = await import("./browser.ts");
  await browserEngine.speak("Xin chao ban", { lang: "vi-VN", rate: 1 });
  assert.ok(mock.state.resumed >= 1);
  assert.equal(mock.state.spoken[0].voice?.voiceURI, "greet-vi");
});

test("quota fallback uses each sentence's language after a partial voice warmup", async () => {
  const { browserEngine } = await import("./browser.ts");
  const { speakChunksPinned } = await import("./engine.ts");
  const mock = installMock();
  mock.emitVoices([voices[0]]);
  await loadVoices(window.speechSynthesis);
  const cloud = {
    supports: () => true,
    async speak() {
      mock.emitVoices(voices);
      throw new Error("429");
    },
  };
  for (const [text, lang] of [["Xin chào", "vi-VN"], ["Hello", "en-US"]]) {
    await speakChunksPinned([cloud, browserEngine], [text], { lang, rate: 1 });
  }
  assert.deepEqual(mock.state.spoken.map(u => u.voice?.lang), ["vi-VN", "en-US"]);
  assert.equal(pickBrowserVoice(voices, "browser:greet-en", "vi-VN"), voices[2]);
});

test("after quota and voice-unavailable, retry with the device language default", async () => {
  const { browserEngine } = await import("./browser.ts");
  const { speakChunksPinned } = await import("./engine.ts");
  const mock = installMock();
  mock.emitVoices(voices);
  window.speechSynthesis.speak = u => {
    mock.state.spoken.push([u.lang, u.voice?.lang]);
    if (u.voice) u.onerror({ error: "voice-unavailable" });
    else u.onend();
  };
  const cloud = { supports: () => true, async speak() { throw new Error("429"); } };
  await speakChunksPinned([cloud, browserEngine], ["Xin chào"], { lang: "vi-VN", rate: 1 });
  assert.deepEqual(mock.state.spoken, [["vi-VN", "vi-VN"], ["vi-VN", undefined]]);
});

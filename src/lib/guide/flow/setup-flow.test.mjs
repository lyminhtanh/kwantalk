import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCommand } from "./commands.ts";
import { runSetup } from "./setup-flow.ts";
import { loadSetup, saveSetup } from "./storage.ts";
import { INITIAL_SETUP, STEPS } from "./types.ts";

/** Fake services that count what the flow did outside itself. */
function fakes({ health = { features: ["tts", "ai-review", "public"] }, keyFails = false, saveFails = false } = {}) {
  const calls = { ensureKey: 0, health: [], saved: [] };
  return {
    calls,
    services: {
      ensureKey: async () => { calls.ensureKey += 1; if (keyFails) throw new Error("no key"); },
      health: async (url, key) => { calls.health.push([url, key]); return health; },
      saveWorker: async (url, features, key) => { if (saveFails) throw new Error("no save"); calls.saved.push([url, features, key]); calls.savedFeatures = features; },
    },
  };
}
const send = (state, event, services) => runSetup(state, event, services);
const URL = "https://kwankii-test.workers.dev";

async function toUrlStep(services, features = ["voice", "publish"]) {
  let s = await send(INITIAL_SETUP, { type: "START" }, services);
  s = await send(s, { type: "PICK_PATH", path: "manual" }, services);
  s = await send(s, { type: "PICK", features }, services);
  for (let i = 0; i < 4; i += 1) s = await send(s, { type: "NEXT" }, services);
  return s;
}

async function toPasteStep(services, device = "linux") {
  let s = await send(INITIAL_SETUP, { type: "START_SCRIPT" }, services);
  s = await send(s, { type: "PICK_DEVICE", device }, services);
  s = await send(s, { type: "NEXT" }, services);
  s = await send(s, { type: "NEXT" }, services);
  return s;
}

test("the whole setup, step by step, saves the Worker only at the end", async () => {
  const { services, calls } = fakes();
  let s = await send(INITIAL_SETUP, { type: "START" }, services);
  assert.equal(s.step, "method");
  s = await send(s, { type: "PICK_PATH", path: "manual" }, services);
  assert.equal(s.step, "features");
  s = await send(s, { type: "PICK", features: ["publish", "voice"] }, services);
  assert.deepEqual([s.step, s.features], ["key", ["voice", "publish"]]);
  assert.equal(calls.ensureKey, 1);
  for (const expected of ["cloudflare", "secret", "bindings", "url"]) {
    s = await send(s, { type: "NEXT" }, services);
    assert.equal(s.step, expected);
  }
  assert.deepEqual(calls.saved, []);
  s = await send(s, { type: "SET_URL", url: `${URL}/` }, services);
  assert.equal(s.step, "done");
  assert.deepEqual(calls.health, [[URL, undefined]]);
  assert.deepEqual(calls.saved, [[URL, ["voice", "publish"], undefined]]);
  assert.deepEqual(calls.savedFeatures, ["voice", "publish"]);
});

test("the script path jumps straight to the device step, walks download, run and paste, and saves the pasted key only at the end", async () => {
  const { services, calls } = fakes();
  let s = await send(INITIAL_SETUP, { type: "START_SCRIPT" }, services);
  assert.deepEqual([s.step, s.path], ["device", "script"]);
  s = await send(s, { type: "PICK_DEVICE", device: "phone" }, services);
  assert.equal(s.step, "device");
  assert.match(s.error, /Chọn máy/);
  s = await send(s, { type: "PICK_DEVICE", device: "linux" }, services);
  assert.deepEqual([s.step, s.device], ["download", "linux"]);
  s = await send(s, { type: "NEXT" }, services);
  assert.equal(s.step, "run");
  s = await send(s, { type: "NEXT" }, services);
  assert.equal(s.step, "paste");
  s = await send(s, { type: "SET_URL", url: URL }, services);
  assert.equal(s.step, "paste");
  assert.match(s.error, /grep APP_KEY/);
  assert.deepEqual(calls.saved, []);
  s = await send(s, { type: "SET_URL", url: `${URL}/`, key: "script-secret-key-123" }, services);
  assert.equal(s.step, "done");
  assert.deepEqual(s.features, ["voice", "ai", "publish"]);
  assert.deepEqual(calls.health, [[URL, "script-secret-key-123"]]);
  assert.deepEqual(calls.saved, [[URL, ["voice", "ai", "publish"], "script-secret-key-123"]]);
  assert.equal(calls.ensureKey, 0);
  assert.ok(!JSON.stringify(s).includes("script-secret-key-123"), "state must not hold the pasted key");
});

test("the script path reports only what the Worker really offers, and a Worker without voice fails toward rerunning the script", async () => {
  const voiceOnly = fakes({ health: { features: ["tts"] } });
  let s = await toPasteStep(voiceOnly.services, "mac");
  assert.equal(s.device, "mac");
  s = await send(s, { type: "SET_URL", url: URL, key: "script-secret-key-123" }, voiceOnly.services);
  assert.equal(s.step, "done");
  assert.deepEqual(s.features, ["voice"]);

  const noVoice = fakes({ health: { features: ["public"] } });
  let t = await toPasteStep(noVoice.services);
  t = await send(t, { type: "SET_URL", url: URL, key: "script-secret-key-123" }, noVoice.services);
  assert.equal(t.step, "failed");
  assert.match(t.error, /binding AI/);
  assert.deepEqual(noVoice.calls.saved, []);

  const wrongKey = fakes({ health: { features: [], problem: "key" } });
  let u = await toPasteStep(wrongKey.services, "windows");
  u = await send(u, { type: "SET_URL", url: URL, key: "script-secret-key-123" }, wrongKey.services);
  assert.equal(u.step, "failed");
  assert.match(u.error, /Terminal/);
  assert.match(u.error, /grep APP_KEY/);
});

test("method comes first for the generic start, and back from either path returns there", async () => {
  const { services } = fakes();
  let s = await send(INITIAL_SETUP, { type: "START" }, services);
  s = await send(s, { type: "PICK_PATH", path: "script" }, services);
  assert.equal(s.step, "device");
  s = await send(s, { type: "BACK" }, services);
  assert.equal(s.step, "method");
  s = await send(s, { type: "BACK" }, services);
  assert.equal(s.step, "idle");
});

test("a Worker that refuses the key or the domain fails with a message that names the cause", async () => {
  for (const [problem, pattern] of [["key", /APP_KEY/], ["origin", /ALLOWED_ORIGINS/]]) {
    const refused = fakes({ health: { features: [], problem } });
    let s = await toUrlStep(refused.services);
    s = await send(s, { type: "SET_URL", url: URL }, refused.services);
    assert.equal(s.step, "failed");
    assert.match(s.error, pattern);
    assert.deepEqual(refused.calls.saved, []);
  }
});

test("events that do not fit the current step change nothing", async () => {
  const { services, calls } = fakes();
  assert.deepEqual(await send(INITIAL_SETUP, { type: "NEXT" }, services), INITIAL_SETUP);
  assert.deepEqual(await send(INITIAL_SETUP, { type: "BACK" }, services), INITIAL_SETUP);
  assert.deepEqual(await send(INITIAL_SETUP, { type: "SET_URL", url: URL }, services), INITIAL_SETUP);
  const atMethod = await send(INITIAL_SETUP, { type: "START" }, services);
  assert.deepEqual(await send(atMethod, { type: "PICK", features: ["voice"] }, services), atMethod);
  const mid = await send(await send(atMethod, { type: "PICK_PATH", path: "manual" }, services), { type: "PICK", features: ["voice"] }, services);
  assert.deepEqual(await send(mid, { type: "START" }, services), mid);
  assert.deepEqual(await send(mid, { type: "START_SCRIPT" }, services), mid);
  assert.deepEqual(await send(mid, { type: "SET_URL", url: URL }, services), mid);
  assert.deepEqual(await send(mid, { type: "PICK", features: ["ai"] }, services), mid);
  assert.deepEqual(calls.saved, []);
});

test("a choice of no feature, a bad address and a failing key are refused with a message", async () => {
  const { services } = fakes();
  let s = await send(INITIAL_SETUP, { type: "START" }, services);
  s = await send(s, { type: "PICK_PATH", path: "manual" }, services);
  s = await send(s, { type: "PICK", features: [] }, services);
  assert.equal(s.step, "features");
  assert.match(s.error, /ít nhất/);
  s = await send(s, { type: "PICK", features: ["bogus"] }, services);
  assert.equal(s.step, "features");

  const broken = fakes({ keyFails: true });
  let t = await send(INITIAL_SETUP, { type: "START" }, broken.services);
  t = await send(t, { type: "PICK_PATH", path: "manual" }, broken.services);
  t = await send(t, { type: "PICK", features: ["voice"] }, broken.services);
  assert.equal(t.step, "features");
  assert.match(t.error, /app key/);

  const u = await toUrlStep(services);
  for (const bad of ["nope", "http://x.workers.dev", "https://example.com", "https://x.workers.dev.evil.com"]) {
    const r = await send(u, { type: "SET_URL", url: bad }, services);
    assert.equal(r.step, "url", bad);
    assert.match(r.error, /workers\.dev/);
  }
});

test("back walks the steps in reverse, and cancel clears everything", async () => {
  const { services } = fakes();
  let s = await toUrlStep(services);
  const seen = [];
  while (s.step !== "idle") {
    seen.push(s.step);
    s = await send(s, { type: "BACK" }, services);
  }
  assert.deepEqual(seen, ["url", "bindings", "secret", "cloudflare", "key", "features", "method"]);
  const mid = await toUrlStep(services);
  assert.deepEqual(await send(mid, { type: "CANCEL" }, services), INITIAL_SETUP);
});

test("a Worker that does not answer or lacks a feature fails with a reason, and can be retried", async () => {
  const silent = fakes({ health: null });
  let s = await toUrlStep(silent.services);
  s = await send(s, { type: "SET_URL", url: URL }, silent.services);
  assert.equal(s.step, "failed");
  assert.match(s.error, /chưa trả lời/);
  assert.deepEqual(silent.calls.saved, []);

  const noKv = fakes({ health: { features: ["tts", "ai-review"] } });
  let t = await toUrlStep(noKv.services, ["publish"]);
  t = await send(t, { type: "SET_URL", url: URL }, noKv.services);
  assert.equal(t.step, "failed");
  assert.match(t.error, /publish/);
  assert.match(t.error, /KV/);
  const back = await send(t, { type: "BACK" }, noKv.services);
  assert.equal(back.step, "url");

  const fixed = fakes();
  const retry = await send(t, { type: "SET_URL", url: URL }, fixed.services);
  assert.equal(retry.step, "done");
  assert.equal(retry.history.filter((step) => step === "url").length, 1);

  const cannotSave = fakes({ saveFails: true });
  let u = await toUrlStep(cannotSave.services);
  u = await send(u, { type: "SET_URL", url: URL }, cannotSave.services);
  assert.equal(u.step, "failed");
  assert.match(u.error, /Cài đặt/);
});

test("no sequence of up to 6 events breaks the rules of the flow", async () => {
  const events = [
    { type: "START" }, { type: "START_SCRIPT" }, { type: "PICK_PATH", path: "manual" }, { type: "PICK_PATH", path: "script" },
    { type: "PICK_DEVICE", device: "linux" }, { type: "PICK", features: [] }, { type: "PICK", features: ["voice"] }, { type: "NEXT" }, { type: "BACK" },
    { type: "SET_URL", url: "nope" }, { type: "SET_URL", url: URL }, { type: "SET_URL", url: URL, key: "fuzz-secret-key-123456" }, { type: "CANCEL" },
  ];
  let frontier = [{ state: INITIAL_SETUP, saved: 0 }];
  let visited = 0;
  for (let depth = 0; depth < 6; depth += 1) {
    const next = [];
    for (const { state } of frontier) {
      for (const event of events) {
        const { services, calls } = fakes();
        const after = await send(state, event, services);
        visited += 1;
        assert.ok(STEPS.includes(after.step), "unknown step");
        assert.ok(after.history.length <= STEPS.length, "history grows without end");
        assert.ok(after.history.every((step) => STEPS.includes(step)));
        assert.ok(calls.ensureKey <= 1 && calls.saved.length <= 1);
        if (calls.saved.length) assert.equal(after.step, "done", "saved a Worker without finishing");
        if (calls.ensureKey) assert.equal(after.step, "key", "made a key outside the choose-features step");
        assert.notEqual(after.step, "checking", "left the flow stuck in checking");
        assert.ok(!/"key"\s*:/.test(JSON.stringify(after)), "state must not hold a key field");
        assert.ok(!JSON.stringify(after).includes("fuzz-secret-key-123456"), "state must not hold a pasted key");
        next.push({ state: after });
      }
    }
    const seen = new Set();
    frontier = next.filter(({ state }) => { const k = JSON.stringify(state); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  assert.ok(visited > 100);
});

test("saved state loads back, and a stale or damaged one starts over with a flag", async () => {
  const { services } = fakes();
  const mid = await toUrlStep(services);
  assert.deepEqual(loadSetup(saveSetup(mid)), { state: mid, reset: false });
  const scriptMid = await toPasteStep(services, "windows");
  assert.deepEqual(loadSetup(saveSetup(scriptMid)), { state: scriptMid, reset: false });
  const legacy = { ...mid };
  delete legacy.path;
  delete legacy.device;
  assert.deepEqual(loadSetup(JSON.stringify(legacy)), { state: { ...legacy, path: null, device: null }, reset: false });
  assert.deepEqual(loadSetup(null), { state: INITIAL_SETUP, reset: false });
  for (const raw of ["{", "null", JSON.stringify({ ...mid, v: 2 }), JSON.stringify({ ...mid, step: "nowhere" }), JSON.stringify({ ...mid, history: "x" }), JSON.stringify({ ...mid, step: "checking" })]) {
    assert.deepEqual(loadSetup(raw), { state: INITIAL_SETUP, reset: true }, raw);
  }
});

test("only a message that is just a command counts as one", () => {
  assert.equal(parseCommand("hủy"), "cancel");
  assert.equal(parseCommand("Huy!"), "cancel");
  assert.equal(parseCommand("quay lại"), "back");
  assert.equal(parseCommand("trợ giúp"), "help");
  assert.equal(parseCommand("help"), "help");
  assert.equal(parseCommand("giúp tôi cài giọng đám mây"), null);
  assert.equal(parseCommand("hủy bài này giúp tôi nhé"), null);
  assert.equal(parseCommand(""), null);
});

test("a request for the script setup jumps straight to the script path", async () => {
  const { wantsScriptSetup } = await import("./intents.ts");
  assert.equal(wantsScriptSetup("cài bằng script"), true);
  assert.equal(wantsScriptSetup("dùng script cài worker"), true);
  assert.equal(wantsScriptSetup("install with the script please"), true);
  assert.equal(wantsScriptSetup("script là gì"), false);
  assert.equal(wantsScriptSetup("cài cloudflare từng bước"), false);
});

test("only a request for step-by-step help with Cloudflare starts the flow", async () => {
  const { wantsStepByStepSetup } = await import("./intents.ts");
  assert.equal(wantsStepByStepSetup("cài cloudflare từng bước"), true);
  assert.equal(wantsStepByStepSetup("hướng dẫn tôi từng bước cài giọng đám mây"), true);
  assert.equal(wantsStepByStepSetup("set up my worker step by step"), true);
  assert.equal(wantsStepByStepSetup("cài giọng đám mây"), false);
  assert.equal(wantsStepByStepSetup("từng bước sao lưu bài"), false);
  assert.equal(wantsStepByStepSetup("cloudflare là gì"), false);
});

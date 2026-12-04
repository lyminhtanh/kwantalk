import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./index.js";

const base = { APP_KEY: "k".repeat(24), ALLOWED_ORIGINS: "https://app.example", AI: { run: async () => new Response("MP3DATA") } };
const call = (path, init = {}, env = base, origin = "https://app.example") =>
  worker.fetch(new Request(`https://w.test${path}`, { ...init, headers: { Origin: origin, Authorization: `Bearer ${base.APP_KEY}`, ...(init.headers ?? {}) } }), env);
const post = (body, env, origin) => call("/tts", { method: "POST", body: JSON.stringify(body) }, env, origin);

test("rejects origins that are not allowed", async () => {
  assert.equal((await post({ text: "Hi" }, base, "https://evil.example")).status, 403);
});
test("rejects a wrong or missing key", async () => {
  assert.equal((await call("/health", { headers: { Authorization: "Bearer nope" } })).status, 401);
  assert.equal((await call("/health", { headers: { Authorization: "" } })).status, 401);
});
test("answers preflight and health with CORS headers", async () => {
  const pre = await call("/tts", { method: "OPTIONS" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), "https://app.example");
  assert.equal((await call("/health")).status, 200);
});
test("validates text", async () => {
  assert.equal((await post({ text: "" })).status, 400);
  assert.equal((await post({ text: "a".repeat(501) })).status, 400);
});
test("returns mp3 and passes a known speaker, defaulting unknown ones", async () => {
  const seen = [];
  const env = { ...base, AI: { run: async (model, input) => (seen.push(input), new Response("MP3DATA")) } };
  const ok = await post({ text: "Hello", speaker: "luna" }, env);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Content-Type"), "audio/mpeg");
  assert.equal(await ok.text(), "MP3DATA");
  await post({ text: "Hello", speaker: "../x" }, env);
  assert.deepEqual(seen.map((item) => item.speaker), ["luna", "asteria"]);
});
test("maps quota error 4006 to 429 and other failures to 502", async () => {
  const quota = { ...base, AI: { run: async () => { throw new Error("4006: you have used up your daily free allocation"); } } };
  const broken = { ...base, AI: { run: async () => { throw new Error("boom"); } } };
  assert.equal((await post({ text: "Hi" }, quota)).status, 429);
  assert.equal((await post({ text: "Hi" }, broken)).status, 502);
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import worker from "./index.js";

const ORIGIN = "https://app.example";
const PUBLISH = "p".repeat(32);
const TOKEN = "learner-token-0123456789abcdef";
const OWNER = "owner_abc123";
const hash = (text) => createHash("sha256").update(text).digest("hex");

function fakeKv() {
  const data = new Map();
  return {
    data,
    async get(key, type) {
      const value = data.get(key);
      if (value === undefined) return null;
      if (type === "json") return JSON.parse(value);
      if (type === "arrayBuffer") return value instanceof ArrayBuffer ? value : new TextEncoder().encode(String(value)).buffer;
      return value;
    },
    async put(key, value) { data.set(key, value); },
    async delete(key) { data.delete(key); },
    async list({ prefix = "" } = {}) {
      return { keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), complete: true };
    },
  };
}

const item = (id, date, extra = {}) => ({
  id, title: `Lesson ${id}`, url: `https://youtu.be/${id}`, date_published: date,
  _kwankii: { version: 1, lang: "en", sentences: [{ en: "Hello there.", vi: "Xin chào." }] }, ...extra,
});

function setup() {
  const FEED = fakeKv();
  const env = { FEED, PUBLISH_KEY: PUBLISH, ALLOWED_ORIGINS: ORIGIN };
  const homeLab = (path, method, body, key = PUBLISH) =>
    worker.fetch(new Request(`https://w.test${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { Authorization: `Bearer ${key}` } }), env);
  const browser = (token = TOKEN, extra = {}, origin = ORIGIN) =>
    worker.fetch(new Request("https://w.test/feed", { headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra } }), env);
  return { env, FEED, homeLab, browser };
}

test("the home lab registers a token, publishes lessons, and the learner reads them newest first", async () => {
  const { homeLab, browser } = setup();
  assert.equal((await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER })).status, 200);
  assert.equal((await homeLab(`/items/${OWNER}`, "PUT", { item: item("a", "2026-12-01T00:00:00Z") })).status, 200);
  assert.equal((await homeLab(`/items/${OWNER}`, "PUT", { item: item("b", "2026-12-03T00:00:00Z") })).status, 200);
  const response = await browser();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(response.headers.get("Content-Type"), /feed\+json/);
  const feed = await response.json();
  assert.equal(feed.version, "https://jsonfeed.org/version/1.1");
  assert.deepEqual(feed.items.map((entry) => entry.id), ["b", "a"]);
  assert.equal(feed.items[0]._kwankii.sentences[0].vi, "Xin chào.");
});

test("publishing the same lesson again replaces it, and only the newest 50 stay", async () => {
  const { homeLab, browser } = setup();
  await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER });
  await homeLab(`/items/${OWNER}`, "PUT", { item: item("same", "2026-01-01T00:00:00Z", { title: "Old" }) });
  await homeLab(`/items/${OWNER}`, "PUT", { item: item("same", "2026-01-01T00:00:00Z", { title: "New" }) });
  for (let index = 0; index < 55; index += 1) {
    await homeLab(`/items/${OWNER}`, "PUT", { item: item(`n${index}`, new Date(Date.UTC(2026, 5, 1, 0, index)).toISOString()) });
  }
  const feed = await (await browser()).json();
  assert.equal(feed.items.length, 50);
  assert.equal(feed.items[0].id, "n54");
  assert.ok(!feed.items.some((entry) => entry.id === "same")); // pushed out by newer ones
});

test("a missing, wrong or revoked token all get the same 401, and learners never see each other's lessons", async () => {
  const { homeLab, browser } = setup();
  await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER });
  await homeLab("/tokens", "PUT", { token_hash: hash("other-learner-token-zzzzzzzz"), owner: "owner_other" });
  await homeLab(`/items/${OWNER}`, "PUT", { item: item("mine", "2026-12-01T00:00:00Z") });
  await homeLab("/items/owner_other", "PUT", { item: item("theirs", "2026-12-02T00:00:00Z") });

  assert.deepEqual((await (await browser()).json()).items.map((entry) => entry.id), ["mine"]);
  const bodies = [];
  for (const token of [null, "wrong-token", TOKEN.slice(0, -1)]) {
    const response = await browser(token);
    assert.equal(response.status, 401);
    bodies.push(await response.text());
  }
  assert.equal(new Set(bodies).size, 1);

  await homeLab(`/tokens/${hash(TOKEN)}`, "DELETE");
  const revoked = await browser();
  assert.equal(revoked.status, 401);
  assert.equal(await revoked.text(), bodies[0]);
});

test("the conditional request returns 304 until something is published", async () => {
  const { homeLab, browser } = setup();
  await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER });
  await homeLab(`/items/${OWNER}`, "PUT", { item: item("a", "2026-12-01T00:00:00Z") });
  const first = await browser();
  const etag = first.headers.get("ETag");
  assert.ok(etag && first.headers.get("Last-Modified"));
  assert.equal((await browser(TOKEN, { "If-None-Match": etag })).status, 304);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await homeLab(`/items/${OWNER}`, "PUT", { item: item("b", "2026-12-02T00:00:00Z") });
  const changed = await browser(TOKEN, { "If-None-Match": etag });
  assert.equal(changed.status, 200);
  assert.notEqual(changed.headers.get("ETag"), etag);
});

test("browsers cannot reach the publish routes, and the write key is required", async () => {
  const { env, homeLab } = setup();
  const fromBrowser = await worker.fetch(new Request("https://w.test/tokens", { method: "PUT", headers: { Origin: ORIGIN, Authorization: `Bearer ${PUBLISH}` }, body: "{}" }), env);
  assert.equal(fromBrowser.status, 401);
  assert.equal((await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER }, "wrong-key")).status, 401);
  assert.equal((await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER }, "")).status, 401);
});

test("origins that are not allowed are refused, and preflight answers with CORS headers", async () => {
  const { env, homeLab, browser } = setup();
  await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER });
  assert.equal((await browser(TOKEN, {}, "https://evil.example")).status, 403);
  const preflight = await worker.fetch(new Request("https://w.test/feed", { method: "OPTIONS", headers: { Origin: ORIGIN } }), env);
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("Access-Control-Allow-Headers"), /authorization/);
});

test("invalid records and items are rejected", async () => {
  const { homeLab } = setup();
  assert.equal((await homeLab("/tokens", "PUT", { token_hash: "short", owner: OWNER })).status, 400);
  assert.equal((await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: "bad owner!" })).status, 400);
  assert.equal((await homeLab(`/items/${OWNER}`, "PUT", { item: { id: "x" } })).status, 400);
  assert.equal((await homeLab(`/items/${OWNER}`, "PUT", { item: item("x", "2026-01-01", { _kwankii: { sentences: [] } }) })).status, 400);
  const big = item("big", "2026-01-01", { _kwankii: { sentences: Array.from({ length: 3000 }, () => ({ en: "a".repeat(30), vi: "b".repeat(30) })) } });
  assert.ok([400, 413].includes((await homeLab(`/items/${OWNER}`, "PUT", { item: big })).status));
});

test("audio blobs: publish-key PUT, learner-token GET, GC on eviction", async () => {
  const { env, FEED, homeLab, browser } = setup();
  await homeLab("/tokens", "PUT", { token_hash: hash(TOKEN), owner: OWNER });
  const viKey = `tts:vi:${hash("Xin chào.")}`;
  const put = await worker.fetch(new Request(`https://w.test/tts/vi/${hash("Xin chào.")}`, { method: "PUT", headers: { Authorization: `Bearer ${PUBLISH}` }, body: new Uint8Array([1, 2, 3]) }), env);
  assert.equal(put.status, 200);
  const got = await worker.fetch(new Request(`https://w.test/tts/vi/${hash("Xin chào.")}`, { headers: { Origin: ORIGIN, Authorization: `Bearer ${TOKEN}` } }), env);
  assert.equal(got.status, 200);
  assert.match(got.headers.get("Content-Type"), /audio\/mpeg/);
  assert.deepEqual([...new Uint8Array(await got.arrayBuffer())], [1, 2, 3]);
  const denied = await worker.fetch(new Request(`https://w.test/tts/vi/${hash("Xin chào.")}`, { headers: { Origin: ORIGIN, Authorization: "wrong" } }), env);
  assert.equal(denied.status, 401);
  const badPut = await worker.fetch(new Request(`https://w.test/tts/vi/${hash("Xin chào.")}`, { method: "PUT", headers: { Authorization: "wrong" }, body: new Uint8Array([1]) }), env);
  assert.equal(badPut.status, 401);

  const withAudio = item("au", "2026-12-01T00:00:00Z");
  withAudio._kwankii.sentences[0].vi_audio_key = viKey;
  await homeLab(`/items/${OWNER}`, "PUT", { item: withAudio });
  assert.ok(FEED.data.has(viKey));
  // Replace it with an item that no longer references the blob -> GC deletes it.
  await homeLab(`/items/${OWNER}`, "PUT", { item: item("au", "2026-12-01T00:00:00Z") });
  assert.ok(!FEED.data.has(viKey));
  assert.equal((await browser()).status, 200);
});

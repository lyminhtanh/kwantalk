import assert from "node:assert/strict";
import { test } from "node:test";
import { runCommunity } from "./community-flow.ts";
import { COMMUNITY_STORAGE_KEY, loadCommunity, saveCommunity } from "./community-storage.ts";
import { COMMUNITY_STEPS, INITIAL_COMMUNITY } from "./community-types.ts";

const entry = (n) => ({ key: `alice.workers.dev/lesson-000${n}`, title: `Lesson ${n}`, level: "beginner", topic: "food", sentence_count: 2, author: "Alice", date_published: "2026-12-01", lesson_url: `https://alice.workers.dev/public/lessons/lesson-000${n}`, feed_url: "https://alice.workers.dev/public/feed" });
const META = { level: "beginner", topic: "food", displayName: "Alice" };

/** Fake services that record every outside call. */
function fakes(over = {}) {
  const calls = { published: [], unpublished: [], imported: [], reported: [], searches: [] };
  const all = Array.from({ length: 7 }, (_, i) => entry(i + 1));
  const services = {
    readiness: async () => "ok",
    directoryReady: () => true,
    publish: async (id, meta) => { calls.published.push([id, meta]); return { title: "My lesson", registered: true }; },
    unpublish: async (id) => { calls.unpublished.push(id); return { title: "My lesson", registered: true }; },
    search: async (q, level, offset) => { calls.searches.push([q, level, offset]); return { items: all.slice(offset, offset + 5), total: all.length }; },
    importEntry: async (item) => { calls.imported.push(item.key); return item.key.endsWith("0002") ? "already" : "added"; },
    report: async (key, reason, note) => { calls.reported.push([key, reason, note]); },
    ...over,
  };
  return { services, calls };
}
const send = (state, event, services) => runCommunity(state, event, services);
const fail = (status, code = "error") => Object.assign(new Error(code), { status, code });

test("publishing: choose, tick, publish; nothing leaves the device before the confirm", async () => {
  const { services, calls } = fakes();
  let s = await send(INITIAL_COMMUNITY, { type: "START_PUBLISH" }, services);
  assert.deepEqual([s.flow, s.step], ["publish", "pick"]);
  s = await send(s, { type: "CHOOSE", lessonId: "lesson-a" }, services);
  assert.equal(s.step, "confirm");
  assert.deepEqual(calls.published, []);
  const untick = await send(s, { type: "CONFIRM", rights: false, meta: META }, services);
  assert.equal(untick.step, "confirm");
  assert.match(untick.error, /quyền/);
  assert.deepEqual(calls.published, []);
  s = await send(s, { type: "CONFIRM", rights: true, meta: META }, services);
  assert.equal(s.step, "done");
  assert.match(s.message, /Đã đăng “My lesson”/);
  assert.deepEqual(calls.published, [["lesson-a", META]]);
});

test("publishing says what is missing when the Worker cannot publish, and does not publish", async () => {
  for (const [readiness, pattern] of [["no-worker", /cài cloudflare/], ["no-kv", /LESSONS/], ["rejected", /từ chối/], ["offline", /Không kết nối/]]) {
    const { services, calls } = fakes({ readiness: async () => readiness });
    const s = await send(INITIAL_COMMUNITY, { type: "START_PUBLISH" }, services);
    assert.equal(s.step, "blocked", readiness);
    assert.match(s.error, pattern);
    assert.deepEqual((await send(s, { type: "CHOOSE", lessonId: "x" }, services)).step, "blocked");
    assert.deepEqual(calls.published, []);
  }
});

test("a failed publish names the cause, and a Directory that did not answer is said plainly", async () => {
  const cases = [[fail(401), /APP_KEY/], [fail(501), /KV/], [fail(409, "too_many_lessons"), /100 bài/], [fail(413), /64 kB/], [fail(0, "network"), /Không có mạng/]];
  for (const [error, pattern] of cases) {
    const { services } = fakes({ publish: async () => { throw error; } });
    let s = await send(INITIAL_COMMUNITY, { type: "START_PUBLISH" }, services);
    s = await send(s, { type: "CHOOSE", lessonId: "lesson-a" }, services);
    s = await send(s, { type: "CONFIRM", rights: true, meta: META }, services);
    assert.equal(s.step, "failed");
    assert.match(s.error, pattern);
  }
  const { services } = fakes({ publish: async () => ({ title: "T", registered: false }) });
  let s = await send(INITIAL_COMMUNITY, { type: "START_PUBLISH" }, services);
  s = await send(s, { type: "CHOOSE", lessonId: "lesson-a" }, services);
  s = await send(s, { type: "CONFIRM", rights: true, meta: META }, services);
  assert.equal(s.step, "done");
  assert.match(s.message, /Chưa báo được Directory/);
});

test("unpublishing needs no tick, and works even when the Worker lacks KV", async () => {
  const { services, calls } = fakes({ readiness: async () => "no-kv" });
  let s = await send(INITIAL_COMMUNITY, { type: "START_UNPUBLISH" }, services);
  assert.deepEqual([s.flow, s.step], ["unpublish", "pick"]);
  s = await send(s, { type: "CHOOSE", lessonId: "lesson-a" }, services);
  s = await send(s, { type: "CONFIRM", rights: false, meta: META }, services);
  assert.equal(s.step, "done");
  assert.match(s.message, /Bản đã có trên máy người khác vẫn còn/);
  assert.deepEqual(calls.unpublished, ["lesson-a"]);
});

test("searching lists a page, loads more without repeats, and says when the Directory is missing", async () => {
  const { services, calls } = fakes();
  let s = await send(INITIAL_COMMUNITY, { type: "START_SEARCH", query: "food", level: "beginner" }, services);
  assert.deepEqual([s.flow, s.step, s.results.length, s.total], ["search", "results", 5, 7]);
  s = await send(s, { type: "MORE" }, services);
  assert.deepEqual(s.results.map((item) => item.title), Array.from({ length: 7 }, (_, i) => `Lesson ${i + 1}`));
  s = await send(s, { type: "MORE" }, services);
  assert.deepEqual(calls.searches, [["food", "beginner", 0], ["food", "beginner", 5]]);

  const none = fakes({ directoryReady: () => false });
  const blocked = await send(INITIAL_COMMUNITY, { type: "START_SEARCH", query: "", level: "" }, none.services);
  assert.equal(blocked.step, "blocked");
  assert.match(blocked.error, /Directory/);
  const down = fakes({ search: async () => { throw fail(0, "offline"); } });
  assert.equal((await send(INITIAL_COMMUNITY, { type: "START_SEARCH", query: "", level: "" }, down.services)).step, "failed");
});

test("importing adds one result and keeps the list; a lesson already owned is said so; an unknown key does nothing", async () => {
  const { services, calls } = fakes();
  let s = await send(INITIAL_COMMUNITY, { type: "START_SEARCH", query: "", level: "" }, services);
  s = await send(s, { type: "IMPORT", key: entry(1).key }, services);
  assert.match(s.message, /Đã thêm “Lesson 1”/);
  assert.equal(s.results.length, 5);
  s = await send(s, { type: "IMPORT", key: entry(2).key }, services);
  assert.match(s.message, /đã có trong Thư viện/);
  const same = await send(s, { type: "IMPORT", key: "nobody/none" }, services);
  assert.deepEqual(same, s);
  assert.deepEqual(calls.imported, [entry(1).key, entry(2).key]);
});

test("a report asks for a reason first, sends it once, and removes the lesson from this learner's list", async () => {
  const { services, calls } = fakes();
  let s = await send(INITIAL_COMMUNITY, { type: "START_SEARCH", query: "", level: "" }, services);
  s = await send(s, { type: "REPORT", key: entry(3).key }, services);
  assert.deepEqual([s.step, s.reportKey], ["reason", entry(3).key]);
  assert.deepEqual(calls.reported, []);
  const back = await send(s, { type: "BACK" }, services);
  assert.deepEqual([back.step, back.reportKey, back.results.length], ["results", "", 5]);
  s = await send(s, { type: "REASON", reason: "copyright", note: "BBC text" }, services);
  assert.equal(s.step, "results");
  assert.deepEqual(calls.reported, [[entry(3).key, "copyright", "BBC text"]]);
  assert.ok(!s.results.some((item) => item.key === entry(3).key));
  assert.equal(s.results.length, 4);
  assert.equal(s.total, 6);
  const broken = fakes({ report: async () => { throw fail(429); } });
  let t = await send(INITIAL_COMMUNITY, { type: "START_SEARCH", query: "", level: "" }, broken.services);
  t = await send(t, { type: "REPORT", key: entry(1).key }, broken.services);
  t = await send(t, { type: "REASON", reason: "spam", note: "" }, broken.services);
  assert.equal(t.step, "reason");
  assert.match(t.error, /nhiều quá/);
});

test("back and cancel return step by step, and events that do not fit change nothing", async () => {
  const { services, calls } = fakes();
  assert.deepEqual(await send(INITIAL_COMMUNITY, { type: "BACK" }, services), INITIAL_COMMUNITY);
  assert.deepEqual(await send(INITIAL_COMMUNITY, { type: "CONFIRM", rights: true, meta: META }, services), INITIAL_COMMUNITY);
  assert.deepEqual(await send(INITIAL_COMMUNITY, { type: "IMPORT", key: "x" }, services), INITIAL_COMMUNITY);
  let s = await send(INITIAL_COMMUNITY, { type: "START_PUBLISH" }, services);
  s = await send(s, { type: "CHOOSE", lessonId: "lesson-a" }, services);
  s = await send(s, { type: "BACK" }, services);
  assert.deepEqual([s.step, s.lessonId], ["pick", ""]);
  assert.deepEqual(await send(s, { type: "START_PUBLISH" }, services), s);
  assert.deepEqual(await send(s, { type: "CANCEL" }, services), INITIAL_COMMUNITY);
  assert.deepEqual(calls.published, []);
});

test("no sequence of up to 5 events breaks the rules of the flow", async () => {
  const events = [
    { type: "START_PUBLISH" }, { type: "START_UNPUBLISH" }, { type: "START_SEARCH", query: "a", level: "" },
    { type: "CHOOSE", lessonId: "lesson-a" }, { type: "CONFIRM", rights: false, meta: META }, { type: "CONFIRM", rights: true, meta: META },
    { type: "MORE" }, { type: "IMPORT", key: entry(1).key }, { type: "REPORT", key: entry(1).key }, { type: "REASON", reason: "spam", note: "" },
    { type: "BACK" }, { type: "CANCEL" },
  ];
  let frontier = [INITIAL_COMMUNITY];
  let visited = 0;
  for (let depth = 0; depth < 5; depth += 1) {
    const next = new Map();
    for (const state of frontier) {
      for (const event of events) {
        const { services, calls } = fakes();
        const after = await send(state, event, services);
        visited += 1;
        assert.ok(COMMUNITY_STEPS.includes(after.step), "unknown step");
        assert.notEqual(after.step, "working", "left stuck in working");
        assert.ok(calls.published.length <= 1 && calls.reported.length <= 1 && calls.imported.length <= 1);
        // A publish happens only from the confirm step of the publish flow, with the tick.
        if (calls.published.length) assert.deepEqual([state.flow, state.step, event.type, event.rights], ["publish", "confirm", "CONFIRM", true]);
        if (calls.reported.length) assert.deepEqual([state.step, event.type], ["reason", "REASON"]);
        if (calls.imported.length) assert.deepEqual([state.flow, state.step], ["search", "results"]);
        if (after.step === "idle") assert.equal(after.flow, null);
        next.set(JSON.stringify(after), after);
      }
    }
    frontier = [...next.values()];
  }
  assert.ok(visited > 200);
});

test("saved state loads back; a search, a half-done call or damaged data starts over", async () => {
  const { services } = fakes();
  let s = await send(INITIAL_COMMUNITY, { type: "START_PUBLISH" }, services);
  s = await send(s, { type: "CHOOSE", lessonId: "lesson-a" }, services);
  assert.deepEqual(loadCommunity(saveCommunity(s)), { state: s, reset: false });
  assert.equal(COMMUNITY_STORAGE_KEY.startsWith("kwankii:guide-flow"), true);
  const search = await send(INITIAL_COMMUNITY, { type: "START_SEARCH", query: "", level: "" }, services);
  assert.deepEqual(loadCommunity(saveCommunity(search)), { state: INITIAL_COMMUNITY, reset: false });
  assert.deepEqual(loadCommunity(JSON.stringify({ ...s, step: "working" })), { state: INITIAL_COMMUNITY, reset: false });
  for (const raw of ["{", "null", JSON.stringify({ ...s, v: 2 }), JSON.stringify({ ...s, step: "nowhere" }), JSON.stringify({ ...s, results: "x" })]) {
    assert.deepEqual(loadCommunity(raw), { state: INITIAL_COMMUNITY, reset: true }, raw);
  }
  assert.deepEqual(loadCommunity(null), { state: INITIAL_COMMUNITY, reset: false });
});

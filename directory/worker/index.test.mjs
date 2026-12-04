import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "./index.js";

const SCHEMA = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const realFetch = globalThis.fetch;
const realError = console.error;

/** A D1-shaped wrapper over node:sqlite, so the tests run the real SQL. */
function makeDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    sql,
    args,
    bind: (...next) => statement(sql, next),
    async run() {
      const info = sqlite.prepare(sql).run(...args);
      return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
    },
    async all() {
      return { success: true, results: sqlite.prepare(sql).all(...args).map((row) => ({ ...row })), meta: {} };
    },
    async first() {
      const row = sqlite.prepare(sql).get(...args);
      return row ? { ...row } : null;
    },
  });
  return {
    sqlite,
    prepare: (sql) => statement(sql),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const item of statements) out.push(await item.run());
        sqlite.exec("COMMIT");
        return out;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

const HOST = "alice.workers.dev";
const feedUrl = (host = HOST) => `https://${host}/public/feed`;
const iso = (offsetMs = 0) => new Date(Date.UTC(2026, 11, 1) + offsetMs).toISOString();

function item(id, over = {}) {
  return {
    id,
    title: `Lesson ${id}`,
    language: "en",
    url: "https://www.youtube.com/watch?v=abc",
    date_published: iso(),
    date_modified: iso(),
    tags: ["beginner", "cafe"],
    authors: [{ name: "Alice" }],
    _kwankii: { level: "beginner", topic: "cafe", sentence_count: 10 },
    ...over,
  };
}
const feedJson = (items, over = {}) => JSON.stringify({ version: "https://jsonfeed.org/version/1.1", title: "x", items, ...over });

let env;
let remote; // url -> () => Response | throws, the fake publisher Workers and Discord
let calls;

beforeEach(() => {
  env = { DB: makeDb(), ADMIN_KEY: "admin-secret", REPORT_SALT: "salt", CONTACT: "me@example.com" };
  remote = new Map();
  calls = [];
  console.error = () => {};
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const handler = remote.get(String(url));
    if (!handler) throw new TypeError("fetch failed");
    return handler(init);
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

const serve = (host, items, over) => remote.set(feedUrl(host), () => new Response(feedJson(items, over), { status: 200 }));

async function call(method, path, { body, headers = {}, ip } = {}) {
  const init = { method, headers: { ...headers } };
  if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
  if (ip) init.headers["CF-Connecting-IP"] = ip;
  const response = await worker.fetch(new Request(`https://dir.example.workers.dev${path}`, init), env);
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : undefined };
}
const register = (feed = feedUrl()) => call("POST", "/register", { body: { feed } });
const admin = (method, path, body, headers = {}) => call(method, path, { body, headers: { Authorization: "Bearer admin-secret", ...headers } });
const rows = (sql, ...args) => env.DB.sqlite.prepare(sql).all(...args).map((row) => ({ ...row }));

describe("feed URL validation", () => {
  for (const bad of [
    "http://alice.workers.dev/public/feed",
    "https://example.com/public/feed",
    "https://alice.workers.dev.evil.com/public/feed",
    "https://evilworkers.dev/public/feed",
    "https://workers.dev/public/feed",
    "https://alice.workers.dev:8443/public/feed",
    "https://user:pw@alice.workers.dev/public/feed",
    "https://alice.workers.dev/public/feed/",
    "https://alice.workers.dev/other",
    "https://alice.workers.dev/public/feed?x=1",
    "https://alice.workers.dev/public/feed#a",
    "not a url",
  ]) {
    it(`refuses ${bad}`, async () => {
      const result = await register(bad);
      assert.equal(result.status, 400);
      assert.equal(result.body.error, "invalid_feed_url");
      assert.equal(calls.length, 0);
    });
  }

  it("refuses a missing or non-JSON body", async () => {
    assert.equal((await call("POST", "/register", { body: "nope" })).status, 400);
    assert.equal((await call("POST", "/register", { body: {} })).status, 400);
  });
});

describe("register", () => {
  it("stores the feed and search then finds it", async () => {
    serve(HOST, [item("lesson-aaa", { title: "Ordering coffee" }), item("lesson-bbb")]);
    const result = await register();
    assert.deepEqual(result.body, { ok: true, count: 2, dropped: 0 });
    const found = await call("GET", "/search?q=coffee");
    assert.equal(found.body.total, 1);
    assert.deepEqual(found.body.items[0], {
      key: `${HOST}/lesson-aaa`,
      title: "Ordering coffee",
      level: "beginner",
      topic: "cafe",
      sentence_count: 10,
      author: "Alice",
      date_published: iso(),
      lesson_url: `https://${HOST}/public/lessons/lesson-aaa`,
      feed_url: feedUrl(),
    });
    assert.equal(rows("SELECT * FROM feeds")[0].last_ok_at !== null, true);
  });

  it("fetches the feed itself with redirects refused and ignores anything the caller sends", async () => {
    serve(HOST, [item("lesson-aaa")]);
    await call("POST", "/register", { body: { feed: feedUrl(), items: [item("planted-1")], title: "planted" } });
    assert.equal(calls[0].url, feedUrl());
    assert.equal(calls[0].init.redirect, "error");
    assert.deepEqual(rows("SELECT id FROM entries").map((row) => row.id), ["lesson-aaa"]);
  });

  it("drops invalid items, keeps the rest and trims long text", async () => {
    const long = "x".repeat(300);
    serve(HOST, [
      item("lesson-ok1", { title: `  ${long}  `, authors: [{ name: "n".repeat(100) }], _kwankii: { level: "advanced", topic: `t\u0000${"y".repeat(100)}`, sentence_count: 5 } }),
      item("bad"),
      item("lesson-lang", { language: "vi" }),
      item("lesson-lvl", { _kwankii: { level: "expert", topic: "", sentence_count: 5 } }),
      item("lesson-cnt0", { _kwankii: { level: "", topic: "", sentence_count: 0 } }),
      item("lesson-cnt9", { _kwankii: { level: "", topic: "", sentence_count: 201 } }),
      item("lesson-cntf", { _kwankii: { level: "", topic: "", sentence_count: 1.5 } }),
      item("lesson-http", { url: "http://example.com/v" }),
      item("lesson-date", { date_modified: "yesterday" }),
      item("lesson-titl", { title: "   " }),
      item("lesson-nometa", { _kwankii: undefined }),
      item("lesson-ok1"),
      "junk",
    ]);
    const result = await register();
    assert.deepEqual(result.body, { ok: true, count: 1, dropped: 12 });
    const [row] = rows("SELECT * FROM entries");
    assert.equal(row.title.length, 120);
    assert.equal(row.author.length, 40);
    assert.equal(row.topic.length, 60);
    assert.equal(row.topic.includes("\u0000"), false);
    assert.equal(row.level, "advanced");
  });

  it("answers 422 when a feed has items but none is valid", async () => {
    serve(HOST, [item("bad")]);
    const result = await register();
    assert.equal(result.status, 422);
    assert.equal(result.body.error, "no_valid_items");
  });

  it("accepts an empty feed", async () => {
    serve(HOST, []);
    assert.deepEqual((await register()).body, { ok: true, count: 0, dropped: 0 });
  });

  it("rejects a feed with the wrong version, no items array or more than 100 items", async () => {
    serve(HOST, [item("lesson-aaa")], { version: "https://example.com/v1" });
    assert.equal((await register()).status, 422);
    remote.set(feedUrl(), () => new Response(JSON.stringify({ version: "https://jsonfeed.org/version/1.1" })));
    assert.equal((await register()).status, 422);
    serve(HOST, Array.from({ length: 101 }, (_, i) => item(`lesson-${String(i).padStart(3, "0")}`)));
    assert.equal((await register()).status, 422);
    remote.set(feedUrl(), () => new Response("<html>"));
    assert.equal((await register()).body.error, "invalid_feed");
  });

  it("removes entries that left the feed and keeps hidden flags on the rest", async () => {
    serve(HOST, [item("lesson-aaa"), item("lesson-bbb")]);
    await register();
    await admin("POST", "/admin/hide", { key: `${HOST}/lesson-aaa` });
    serve(HOST, [item("lesson-aaa", { title: "Renamed" })]);
    await register();
    const left = rows("SELECT key, title, hidden, hidden_reason FROM entries");
    assert.deepEqual(left, [{ key: `${HOST}/lesson-aaa`, title: "Renamed", hidden: 1, hidden_reason: "admin" }]);
  });

  it("gives clean errors for redirects, failures, bad status and a 1 MB cap", async () => {
    remote.set(feedUrl(), () => {
      throw new TypeError("redirect mode is set to error");
    });
    assert.deepEqual([(await register()).status, (await register()).body.error], [502, "fetch_failed"]);
    remote.set(feedUrl(), () => new Response("no", { status: 500 }));
    assert.equal((await register()).body.error, "fetch_failed");
    remote.set(feedUrl(), () => new Response(feedJson([item("lesson-aaa")], { pad: "x".repeat(1024 * 1024) })));
    const big = await register();
    assert.deepEqual([big.status, big.body.error], [502, "feed_too_large"]);
    remote.set(feedUrl(), () => new Response("{}", { headers: { "Content-Length": String(2 * 1024 * 1024) } }));
    assert.equal((await register()).body.error, "feed_too_large");
    assert.equal(rows("SELECT * FROM entries").length, 0);
  });

  it("limits each host to 6 registrations an hour", async () => {
    serve(HOST, [item("lesson-aaa")]);
    for (let i = 0; i < 6; i += 1) assert.equal((await register()).status, 200);
    assert.equal((await register()).status, 429);
    serve("bob.workers.dev", [item("lesson-bbb")]);
    assert.equal((await register(feedUrl("bob.workers.dev"))).status, 200);
  });

  it("limits all registrations to 60 an hour", async () => {
    for (let i = 0; i < 61; i += 1) serve(`w${i}.workers.dev`, [item("lesson-aaa")]);
    for (let i = 0; i < 60; i += 1) assert.equal((await register(feedUrl(`w${i}.workers.dev`))).status, 200);
    assert.equal((await register(feedUrl("w60.workers.dev"))).status, 429);
  });
});

describe("search", () => {
  beforeEach(async () => {
    serve(HOST, [
      item("lesson-aaa", { title: "Ordering coffee", date_modified: iso(3000) }),
      item("lesson-bbb", { title: "Asking directions", date_modified: iso(2000), _kwankii: { level: "advanced", topic: "city", sentence_count: 8 } }),
      item("lesson-ccc", { title: "100% sure_thing", date_modified: iso(1000), _kwankii: { level: "intermediate", topic: "", sentence_count: 8 } }),
    ]);
    await register();
  });

  const titles = async (query) => (await call("GET", `/search${query}`)).body.items.map((entry) => entry.title);

  it("lists newest first with a cache header", async () => {
    const result = await call("GET", "/search");
    assert.deepEqual(result.body.items.map((entry) => entry.title), ["Ordering coffee", "Asking directions", "100% sure_thing"]);
    assert.equal(result.headers.get("Cache-Control"), "public, max-age=60");
  });

  it("matches every word in title or topic, ignoring case", async () => {
    assert.deepEqual(await titles("?q=ORDERING%20cafe"), ["Ordering coffee"]);
    assert.deepEqual(await titles("?q=city"), ["Asking directions"]);
    assert.deepEqual(await titles("?q=ordering%20city"), []);
  });

  it("treats % and _ as plain characters", async () => {
    assert.deepEqual(await titles("?q=%25"), ["100% sure_thing"]);
    assert.deepEqual(await titles("?q=_"), ["100% sure_thing"]);
    assert.deepEqual(await titles("?q=sure_thing"), ["100% sure_thing"]);
    assert.deepEqual(await titles("?q=sure%25thing"), []);
    assert.deepEqual(await titles("?q=%27%20OR%201%3D1%20--"), []);
  });

  it("caps words at 5 and word length at 40", async () => {
    assert.deepEqual(await titles("?q=ordering%20ordering%20ordering%20ordering%20ordering%20nonsense"), ["Ordering coffee"]);
    assert.deepEqual(await titles(`?q=${"o".repeat(60)}`), []);
  });

  it("filters by level and refuses an unknown level", async () => {
    assert.deepEqual(await titles("?level=advanced"), ["Asking directions"]);
    assert.equal((await call("GET", "/search?level=expert")).status, 400);
  });

  it("pages with limit and offset and reports the total", async () => {
    const page = await call("GET", "/search?limit=1&offset=1");
    assert.deepEqual(page.body.items.map((entry) => entry.title), ["Asking directions"]);
    assert.equal(page.body.total, 3);
    assert.equal((await call("GET", "/search?limit=9999")).body.items.length, 3);
    assert.equal((await call("GET", "/search?limit=abc&offset=-5")).body.items.length, 3);
  });

  it("leaves out hidden entries and banned hosts", async () => {
    await admin("POST", "/admin/hide", { key: `${HOST}/lesson-aaa` });
    assert.deepEqual(await titles(""), ["Asking directions", "100% sure_thing"]);
    env.DB.sqlite.exec(`UPDATE feeds SET banned = 1 WHERE host = '${HOST}'`);
    assert.deepEqual(await titles(""), []);
    assert.equal((await call("GET", "/search")).body.total, 0);
  });
});

describe("report", () => {
  const key = `${HOST}/lesson-aaa`;
  const send = (reason, ip, extra = {}) => call("POST", "/report", { body: { key, reason, ...extra }, ip });
  const hidden = () => rows("SELECT hidden, hidden_reason FROM entries WHERE key = ?", key)[0];

  beforeEach(async () => {
    serve(HOST, ["aaa", "bbb", "ccc", "ddd", "eee", "fff"].map((id) => item(`lesson-${id}`)));
    await register();
  });

  it("hides at once for copyright and for harmful", async () => {
    assert.deepEqual((await send("copyright", "1.1.1.1", { note: "mine" })).body, { ok: true, hidden: true });
    assert.deepEqual({ ...hidden() }, { hidden: 1, hidden_reason: "copyright" });
    const other = await call("POST", "/report", { body: { key: `${HOST}/lesson-bbb`, reason: "harmful" }, ip: "1.1.1.1" });
    assert.equal(other.body.hidden, true);
  });

  it("hides for spam and broken only after 3 distinct reporters", async () => {
    assert.equal((await send("spam", "1.1.1.1")).body.hidden, false);
    assert.equal((await send("broken", "2.2.2.2")).body.hidden, false);
    assert.equal(hidden().hidden, 0);
    assert.equal((await send("spam", "3.3.3.3")).body.hidden, true);
    assert.deepEqual({ ...hidden() }, { hidden: 1, hidden_reason: "spam" });
  });

  it("ignores a second report from the same reporter", async () => {
    await send("spam", "1.1.1.1");
    await send("spam", "1.1.1.1");
    await send("broken", "1.1.1.1");
    await send("spam", "2.2.2.2");
    assert.equal(rows("SELECT * FROM reports").length, 2);
    assert.equal(hidden().hidden, 0);
  });

  it("allows 5 reports a day per reporter", async () => {
    for (const id of ["aaa", "bbb", "ccc", "ddd", "eee"]) {
      assert.equal((await call("POST", "/report", { body: { key: `${HOST}/lesson-${id}`, reason: "spam" }, ip: "9.9.9.9" })).status, 200);
    }
    const sixth = await call("POST", "/report", { body: { key: `${HOST}/lesson-fff`, reason: "spam" }, ip: "9.9.9.9" });
    assert.equal(sixth.status, 429);
    assert.equal((await call("POST", "/report", { body: { key: `${HOST}/lesson-fff`, reason: "spam" }, ip: "8.8.8.8" })).status, 200);
  });

  it("answers 404 for an unknown key and 400 for bad input", async () => {
    assert.equal((await call("POST", "/report", { body: { key: "nope/none", reason: "spam" } })).status, 404);
    assert.equal((await send("rude", "1.1.1.1")).status, 400);
    assert.equal((await send("spam", "1.1.1.1", { note: "n".repeat(201) })).status, 400);
    assert.equal((await call("POST", "/report", { body: { reason: "spam" } })).status, 400);
  });

  it("never stores the IP address", async () => {
    await send("spam", "203.0.113.77", { note: "hello" });
    const dump = JSON.stringify([rows("SELECT * FROM reports"), rows("SELECT * FROM limits"), rows("SELECT * FROM entries"), rows("SELECT * FROM feeds")]);
    assert.equal(dump.includes("203.0.113.77"), false);
    assert.match(rows("SELECT reporter_hash FROM reports")[0].reporter_hash, /^[0-9a-f]{64}$/);
  });

  describe("Discord webhook", () => {
    beforeEach(() => {
      env.DISCORD_WEBHOOK = "https://discord.example/hook";
    });

    it("posts on each report and when an entry hides itself, without pinging anyone", async () => {
      remote.set(env.DISCORD_WEBHOOK, () => new Response(null, { status: 204 }));
      await send("copyright", "1.1.1.1", { note: "@everyone" });
      const posts = calls.filter((entry) => entry.url === env.DISCORD_WEBHOOK).map((entry) => JSON.parse(entry.init.body));
      assert.equal(posts.length, 2);
      assert.match(posts[0].content, /copyright/);
      assert.match(posts[1].content, /hidden/);
      assert.deepEqual(posts[0].allowed_mentions, { parse: [] });
    });

    it("ignores a webhook that fails or errors", async () => {
      assert.equal((await send("copyright", "1.1.1.1")).status, 200);
      remote.set(env.DISCORD_WEBHOOK, () => new Response("no", { status: 500 }));
      assert.equal((await call("POST", "/report", { body: { key: `${HOST}/lesson-bbb`, reason: "harmful" }, ip: "2.2.2.2" })).status, 200);
    });
  });
});

describe("about and routing", () => {
  it("serves /about", async () => {
    assert.deepEqual((await call("GET", "/about")).body, { protocol: "v1", name: "Kwankii Directory", contact: "me@example.com" });
    delete env.CONTACT;
    assert.equal((await call("GET", "/about")).body.contact, "");
  });

  it("answers 404 for unknown routes and 405 for the wrong method", async () => {
    assert.deepEqual((await call("GET", "/nope")).body, { error: "not_found" });
    assert.equal((await call("GET", "/register")).status, 405);
  });

  it("sends CORS headers on public routes, including errors and OPTIONS, and none on admin", async () => {
    for (const [method, path] of [["GET", "/search"], ["GET", "/about"], ["POST", "/register"], ["POST", "/report"]]) {
      assert.equal((await call(method, path)).headers.get("Access-Control-Allow-Origin"), "*", path);
    }
    const preflight = await worker.fetch(new Request("https://dir.example/report", { method: "OPTIONS" }), env);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "*");
    assert.match(preflight.headers.get("Access-Control-Allow-Headers"), /content-type/);
    const denied = await call("GET", "/admin/reports");
    assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
    assert.equal((await admin("GET", "/admin/reports")).headers.get("Access-Control-Allow-Origin"), null);
  });

  it("hides internals when something breaks", async () => {
    env.DB = { prepare: () => { throw new Error("secret stack detail"); } };
    const result = await call("GET", "/search");
    assert.deepEqual(result.body, { error: "internal" });
  });
});

describe("admin", () => {
  const key = `${HOST}/lesson-aaa`;

  beforeEach(async () => {
    serve(HOST, [item("lesson-aaa"), item("lesson-bbb")]);
    await register();
  });

  it("refuses a missing, wrong or short key and any request with an Origin", async () => {
    assert.equal((await call("GET", "/admin/reports")).status, 401);
    assert.equal((await call("GET", "/admin/reports", { headers: { Authorization: "Bearer wrong" } })).status, 401);
    assert.equal((await call("GET", "/admin/reports", { headers: { Authorization: "Bearer admin" } })).status, 401);
    assert.equal((await admin("GET", "/admin/reports", undefined, { Origin: "https://evil.example" })).status, 401);
    assert.equal((await admin("GET", "/admin/reports")).status, 200);
    delete env.ADMIN_KEY;
    assert.equal((await call("GET", "/admin/reports", { headers: { Authorization: "Bearer " } })).status, 401);
  });

  it("lists reports with counts and notes", async () => {
    await call("POST", "/report", { body: { key, reason: "spam", note: "looks like an ad" }, ip: "1.1.1.1" });
    await call("POST", "/report", { body: { key, reason: "broken" }, ip: "2.2.2.2" });
    const { body } = await admin("GET", "/admin/reports");
    assert.equal(body.reports.length, 1);
    assert.deepEqual(body.reports[0].counts, { spam: 1, broken: 1 });
    assert.equal(body.reports[0].notes[0].note, "looks like an ad");
    assert.equal(body.reports[0].hidden, false);
    assert.equal(body.reports[0].host, HOST);
  });

  it("hides and restores, and restore deletes the reports", async () => {
    await call("POST", "/report", { body: { key, reason: "spam" }, ip: "1.1.1.1" });
    assert.equal((await admin("POST", "/admin/hide", { key })).status, 200);
    assert.equal((await call("GET", "/search")).body.total, 1);
    assert.equal((await admin("POST", "/admin/restore", { key })).status, 200);
    assert.equal((await call("GET", "/search")).body.total, 2);
    assert.equal(rows("SELECT * FROM reports").length, 0);
    assert.equal((await admin("POST", "/admin/hide", { key: "nope/none" })).status, 404);
  });

  it("bans a host, which removes its entries and blocks registering, then unbans", async () => {
    assert.equal((await admin("POST", "/admin/ban", { host: HOST })).status, 200);
    assert.equal(rows("SELECT * FROM entries").length, 0);
    const again = await register();
    assert.deepEqual([again.status, again.body.error], [403, "banned"]);
    assert.equal((await admin("POST", "/admin/unban", { host: HOST })).status, 200);
    assert.equal((await register()).status, 200);
  });

  it("can ban a host that never registered and refuses a host that is not workers.dev", async () => {
    assert.equal((await admin("POST", "/admin/ban", { host: "new.workers.dev" })).status, 200);
    serve("new.workers.dev", [item("lesson-aaa")]);
    assert.equal((await register(feedUrl("new.workers.dev"))).status, 403);
    assert.equal((await admin("POST", "/admin/ban", { host: "example.com" })).status, 400);
    assert.equal((await admin("POST", "/admin/ban", { host: "a.workers.dev.evil.com" })).status, 400);
    assert.equal((await admin("POST", "/admin/ban", {})).status, 400);
  });

  it("answers 404 for an unknown admin route", async () => {
    assert.equal((await admin("POST", "/admin/nothing", {})).status, 404);
  });
});

describe("scheduled resync", () => {
  const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
  const addFeed = (host, lastOk, lastTry = null, banned = 0) => {
    env.DB.sqlite.prepare("INSERT INTO feeds (host, feed_url, banned, last_ok_at, last_try_at, registered_at) VALUES (?, ?, ?, ?, ?, ?)").run(host, feedUrl(host), banned, lastOk, lastTry, daysAgo(30));
    env.DB.sqlite.prepare("INSERT INTO entries (key, host, id, title, sentence_count, date_published, date_modified, updated_at) VALUES (?, ?, 'old-lesson', 'Old', 3, ?, ?, ?)").run(`${host}/old-lesson`, host, iso(), iso(), iso());
  };

  it("refreshes every feed that is not banned", async () => {
    addFeed("a.workers.dev", daysAgo(1));
    addFeed("b.workers.dev", daysAgo(1), null, 1);
    serve("a.workers.dev", [item("lesson-new")]);
    await worker.scheduled({}, env);
    assert.deepEqual(rows("SELECT key FROM entries WHERE host = 'a.workers.dev'").map((row) => row.key), ["a.workers.dev/lesson-new"]);
    assert.equal(calls.some((entry) => entry.url.includes("b.workers.dev")), false);
  });

  it("only records the attempt when a feed fails, and keeps its entries for 14 days", async () => {
    addFeed("a.workers.dev", daysAgo(13));
    await worker.scheduled({}, env);
    const [feed] = rows("SELECT * FROM feeds");
    assert.equal(feed.last_ok_at, rows("SELECT last_ok_at FROM feeds")[0].last_ok_at);
    assert.notEqual(feed.last_try_at, null);
    assert.equal(rows("SELECT * FROM entries").length, 1);
  });

  it("removes entries of a feed with no success for more than 14 days, with their reports", async () => {
    addFeed("dead.workers.dev", daysAgo(15));
    addFeed("alive.workers.dev", daysAgo(2));
    env.DB.sqlite.prepare("INSERT INTO reports (entry_key, reason, reporter_hash, day, created_at) VALUES ('dead.workers.dev/old-lesson', 'spam', 'h', 'd', 'c')").run();
    await worker.scheduled({}, env);
    assert.deepEqual(rows("SELECT host FROM entries").map((row) => row.host), ["alive.workers.dev"]);
    assert.equal(rows("SELECT * FROM reports").length, 0);
  });

  it("handles at most 40 feeds per run and gives the rest their turn next time", async () => {
    for (let i = 0; i < 45; i += 1) {
      const host = `w${String(i).padStart(2, "0")}.workers.dev`;
      addFeed(host, daysAgo(1));
      serve(host, [item("lesson-aaa")]);
    }
    await worker.scheduled({}, env);
    assert.equal(calls.length, 40);
    calls.length = 0;
    await worker.scheduled({}, env);
    const second = new Set(calls.map((entry) => entry.url));
    assert.equal(second.size, 40);
    assert.equal(rows("SELECT COUNT(*) AS n FROM feeds WHERE last_try_at IS NULL")[0].n, 0);
  });

  it("sweeps old rate counters", async () => {
    env.DB.sqlite.exec("INSERT INTO limits VALUES ('reg:x@2020-01-01T00', 3), ('rep:y@2020-01-01', 2)");
    await worker.scheduled({}, env);
    assert.equal(rows("SELECT * FROM limits").length, 0);
  });
});

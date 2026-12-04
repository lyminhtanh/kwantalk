// Kwankii Directory (ADR 0014): a Cloudflare Worker with a D1 database that lists public lessons
// published by other learners' Workers. It holds no lesson text, only pointers (title, topic, level, dates).
// It never trusts a publisher: on /register it fetches the feed itself and records only what it reads there.
// Bindings: DB (D1). Secrets and vars: ADMIN_KEY (secret, needed for /admin), REPORT_SALT (secret),
// DISCORD_WEBHOOK (optional secret), CONTACT (optional var shown at /about).

const FEED_PATH = "/public/feed";
const HOST_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.workers\.dev$/;
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const LEVELS = ["beginner", "intermediate", "advanced"];
const REASONS = ["copyright", "harmful", "spam", "broken"];
const MAX_FEED_BYTES = 1024 * 1024;
const MAX_ITEMS = 100;
const MAX_BODY = 4096;
const FETCH_TIMEOUT_MS = 5000;
const REGISTER_PER_HOST_HOUR = 6;
const REGISTER_ALL_HOUR = 60;
const REPORTS_PER_DAY = 5;
const SOFT_REPORTS_TO_HIDE = 3;
const DEAD_AFTER_DAYS = 14;
const FEEDS_PER_RUN = 40;

const PUBLIC_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares secrets by their hashes so the time taken does not depend on where they differ or on their length. */
async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256Hex(String(a)), sha256Hex(String(b))]);
  let diff = 0;
  for (let i = 0; i < ha.length; i += 1) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

/** One line of plain text: control characters become spaces, then it is trimmed and cut to `max`. */
const clean = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, max) : "");

/** Returns the lower-case workers.dev host of a feed address, or undefined if the address is not an acceptable feed. */
function feedHost(raw) {
  if (typeof raw !== "string" || raw.length > 200) return undefined;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  const ok = url.protocol === "https:" && url.port === "" && !url.username && !url.password && url.pathname === FEED_PATH && !url.search && !url.hash && HOST_RE.test(url.hostname);
  return ok ? url.hostname : undefined;
}

const hourOf = (now) => now.toISOString().slice(0, 13);
const dayOf = (now) => now.toISOString().slice(0, 10);

/** Adds one to a counter and returns the new value. Buckets end in "@<hour or day>" so a sweep can find old ones. */
async function bump(db, bucket) {
  const row = await db.prepare("INSERT INTO limits (bucket, n) VALUES (?, 1) ON CONFLICT(bucket) DO UPDATE SET n = n + 1 RETURNING n").bind(bucket).first();
  return row.n;
}

/** Posts a short plain message to Discord. A failure here must never fail the request. */
async function notify(env, content) {
  if (!env.DISCORD_WEBHOOK) return;
  try {
    const response = await fetch(env.DISCORD_WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // allowed_mentions stops a reporter's note from pinging @everyone.
      body: JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) console.error("Discord webhook answered", response.status);
  } catch (error) {
    console.error("Discord webhook failed", String(error?.message ?? error));
  }
}

class FeedError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

/** Reads a response body as text, refusing anything over `max` bytes. */
async function readLimited(response, max) {
  if (Number(response.headers.get("Content-Length")) > max) throw new FeedError("feed_too_large", 502);
  if (!response.body) {
    const whole = await response.text();
    if (new TextEncoder().encode(whole).length > max) throw new FeedError("feed_too_large", 502);
    return whole;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new FeedError("feed_too_large", 502);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(concat(chunks, size));
}

function concat(chunks, size) {
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

const isoDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return undefined;
  const time = Date.parse(value);
  // Re-serialised so every stored date sorts the same way as a string.
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
};

/** Turns one feed item into a row, or undefined when it is not acceptable. Only what is read here is stored. */
function validItem(item, host) {
  if (!item || typeof item !== "object" || typeof item.id !== "string" || !ID_RE.test(item.id)) return undefined;
  const meta = item._kwankii;
  if (!meta || typeof meta !== "object") return undefined;
  const title = clean(item.title, 120);
  const level = meta.level === undefined || meta.level === null ? "" : meta.level;
  const count = meta.sentence_count;
  const published = isoDate(item.date_published);
  const modified = isoDate(item.date_modified);
  if (!title || item.language !== "en" || (level !== "" && !LEVELS.includes(level))) return undefined;
  if (!Number.isInteger(count) || count < 1 || count > 200 || !published || !modified) return undefined;
  let video = "";
  if (item.url !== undefined && item.url !== null && item.url !== "") {
    try {
      const parsed = new URL(item.url);
      if (typeof item.url !== "string" || parsed.protocol !== "https:" || parsed.href.length > 300) return undefined;
      video = parsed.href;
    } catch {
      return undefined;
    }
  }
  return {
    key: `${host}/${item.id}`,
    host,
    id: item.id,
    title,
    topic: clean(meta.topic, 60),
    level,
    sentence_count: count,
    author: clean(item.authors?.[0]?.name, 40),
    video_url: video,
    date_published: published,
    date_modified: modified,
  };
}

const UPSERT = `INSERT INTO entries (key, host, id, title, topic, level, sentence_count, author, video_url, date_published, date_modified, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(key) DO UPDATE SET title = excluded.title, topic = excluded.topic, level = excluded.level, sentence_count = excluded.sentence_count,
  author = excluded.author, video_url = excluded.video_url, date_published = excluded.date_published, date_modified = excluded.date_modified, updated_at = excluded.updated_at`;

/** Fetches a feed and stores what is valid in it. Throws FeedError with a clean code. Used by /register and the daily resync. */
async function syncFeed(env, host) {
  const feedUrl = `https://${host}${FEED_PATH}`;
  let text;
  try {
    // redirect:"error" so a feed cannot send the Directory to some other address.
    const response = await fetch(feedUrl, { redirect: "error", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Accept: "application/feed+json, application/json" } });
    if (!response.ok) throw new FeedError("fetch_failed", 502);
    text = await readLimited(response, MAX_FEED_BYTES);
  } catch (error) {
    if (error instanceof FeedError) throw error;
    throw new FeedError("fetch_failed", 502);
  }
  let feed;
  try {
    feed = JSON.parse(text);
  } catch {
    throw new FeedError("invalid_feed", 422);
  }
  if (typeof feed?.version !== "string" || !feed.version.startsWith("https://jsonfeed.org/version/1") || !Array.isArray(feed.items) || feed.items.length > MAX_ITEMS) {
    throw new FeedError("invalid_feed", 422);
  }
  const rows = [];
  const seen = new Set();
  for (const item of feed.items) {
    const row = validItem(item, host);
    if (row && !seen.has(row.key)) {
      seen.add(row.key);
      rows.push(row);
    }
  }
  if (feed.items.length > 0 && rows.length === 0) throw new FeedError("no_valid_items", 422);

  const now = new Date().toISOString();
  const db = env.DB;
  const existing = (await db.prepare("SELECT key FROM entries WHERE host = ?").bind(host).all()).results.map((row) => row.key);
  const statements = [
    // A new row keeps hidden = 0; an existing row keeps its hidden flag because the upsert does not touch it.
    ...rows.map((row) => db.prepare(UPSERT).bind(row.key, row.host, row.id, row.title, row.topic, row.level, row.sentence_count, row.author, row.video_url, row.date_published, row.date_modified, now)),
    // Deleted one by one: D1 allows only 100 bound values per query.
    ...existing.filter((key) => !seen.has(key)).flatMap((key) => [db.prepare("DELETE FROM entries WHERE key = ?").bind(key), db.prepare("DELETE FROM reports WHERE entry_key = ?").bind(key)]),
    db.prepare("INSERT INTO feeds (host, feed_url, registered_at, last_ok_at, last_try_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(host) DO UPDATE SET feed_url = excluded.feed_url, last_ok_at = excluded.last_ok_at, last_try_at = excluded.last_try_at").bind(host, feedUrl, now, now, now),
  ];
  await db.batch(statements);
  return { count: rows.length, dropped: feed.items.length - rows.length };
}

// ---- Public routes ----

async function readJson(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return undefined;
  try {
    const body = JSON.parse(raw);
    return body && typeof body === "object" ? body : undefined;
  } catch {
    return undefined;
  }
}

async function register(request, env, cors) {
  const body = await readJson(request);
  if (!body) return json({ error: "invalid_json" }, 400, cors);
  const host = feedHost(body.feed);
  if (!host) return json({ error: "invalid_feed_url" }, 400, cors);
  const feed = await env.DB.prepare("SELECT banned FROM feeds WHERE host = ?").bind(host).first();
  if (feed?.banned) return json({ error: "banned" }, 403, cors);

  const hour = hourOf(new Date());
  const perHost = await bump(env.DB, `reg:${host}@${hour}`);
  const overall = await bump(env.DB, `reg:all@${hour}`);
  if (perHost > REGISTER_PER_HOST_HOUR || overall > REGISTER_ALL_HOUR) return json({ error: "rate_limited" }, 429, cors);

  try {
    const result = await syncFeed(env, host);
    return json({ ok: true, ...result }, 200, cors);
  } catch (error) {
    if (error instanceof FeedError) return json({ error: error.code }, error.status, cors);
    throw error;
  }
}

/** Escapes LIKE wildcards so a query of "%" or "_" matches only those characters. */
const likeWord = (word) => `%${word.replace(/[\\%_]/g, "\\$&").toLowerCase()}%`;

async function search(url, env, cors) {
  const words = url.searchParams.get("q")?.split(/\s+/).filter(Boolean).slice(0, 5).map((word) => word.slice(0, 40)) ?? [];
  const level = url.searchParams.get("level") ?? "";
  if (level && !LEVELS.includes(level)) return json({ error: "invalid_level" }, 400, cors);
  const limit = Math.min(Math.max(Number.parseInt(url.searchParams.get("limit") ?? "", 10) || 20, 1), 50);
  const offset = Math.min(Math.max(Number.parseInt(url.searchParams.get("offset") ?? "", 10) || 0, 0), 100000);

  const where = ["e.hidden = 0", "f.banned = 0"];
  const args = [];
  for (const word of words) {
    where.push("(e.title LIKE ? ESCAPE '\\' OR e.topic LIKE ? ESCAPE '\\')");
    args.push(likeWord(word), likeWord(word));
  }
  if (level) {
    where.push("e.level = ?");
    args.push(level);
  }
  const from = `FROM entries e JOIN feeds f ON f.host = e.host WHERE ${where.join(" AND ")}`;
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...args).first()).n;
  const rows = (await env.DB.prepare(`SELECT e.key, e.host, e.id, e.title, e.level, e.topic, e.sentence_count, e.author, e.date_published, f.feed_url ${from} ORDER BY e.date_modified DESC, e.key LIMIT ? OFFSET ?`).bind(...args, limit, offset).all()).results;
  const items = rows.map((row) => ({
    key: row.key,
    title: row.title,
    level: row.level,
    topic: row.topic,
    sentence_count: row.sentence_count,
    author: row.author,
    date_published: row.date_published,
    lesson_url: `https://${row.host}/public/lessons/${row.id}`,
    feed_url: row.feed_url,
  }));
  return json({ items, total }, 200, { ...cors, "Cache-Control": "public, max-age=60" });
}

async function report(request, env, cors) {
  const body = await readJson(request);
  if (!body || typeof body.key !== "string" || !REASONS.includes(body.reason) || (body.note !== undefined && (typeof body.note !== "string" || body.note.length > 200))) {
    return json({ error: "invalid_report" }, 400, cors);
  }
  const db = env.DB;
  const entry = await db.prepare("SELECT key, title, hidden FROM entries WHERE key = ?").bind(body.key).first();
  if (!entry) return json({ error: "not_found" }, 404, cors);

  const now = new Date();
  const day = dayOf(now);
  // Hashing with a secret salt and the day means the same person is recognised for one day only, and the IP is never stored.
  const reporter = await sha256Hex(`${env.REPORT_SALT ?? ""}${day}${request.headers.get("CF-Connecting-IP") ?? ""}`);
  const again = await db.prepare("SELECT 1 AS yes FROM reports WHERE entry_key = ? AND reporter_hash = ?").bind(entry.key, reporter).first();
  if (again) return json({ ok: true, hidden: entry.hidden === 1 }, 200, cors);
  if (await bump(db, `rep:${reporter}@${day}`) > REPORTS_PER_DAY) return json({ error: "rate_limited" }, 429, cors);

  const note = clean(body.note, 200);
  await db.prepare("INSERT INTO reports (entry_key, reason, note, reporter_hash, day, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(entry.key, body.reason, note, reporter, day, now.toISOString()).run();
  await notify(env, `Report on "${entry.title}" (${entry.key}): ${body.reason}${note ? ` - ${note}` : ""}`);

  let hide = false;
  if (body.reason === "copyright" || body.reason === "harmful") {
    hide = true;
  } else {
    const row = await db.prepare("SELECT COUNT(DISTINCT reporter_hash) AS n FROM reports WHERE entry_key = ? AND reason IN ('spam', 'broken')").bind(entry.key).first();
    hide = row.n >= SOFT_REPORTS_TO_HIDE;
  }
  if (hide && entry.hidden !== 1) {
    await db.prepare("UPDATE entries SET hidden = 1, hidden_reason = ? WHERE key = ?").bind(body.reason, entry.key).run();
    await notify(env, `Entry hidden automatically: "${entry.title}" (${entry.key}), reason ${body.reason}`);
  }
  return json({ ok: true, hidden: hide || entry.hidden === 1 }, 200, cors);
}

// ---- Admin routes (the owner's script only; browsers never call these) ----

async function adminReports(env) {
  const db = env.DB;
  const entries = (await db.prepare("SELECT key, title, host, hidden, hidden_reason FROM entries WHERE key IN (SELECT entry_key FROM reports) ORDER BY key").all()).results;
  const counts = (await db.prepare("SELECT entry_key, reason, COUNT(*) AS n FROM reports GROUP BY entry_key, reason").all()).results;
  const notes = (await db.prepare("SELECT entry_key, reason, note, created_at FROM reports WHERE note != '' ORDER BY id DESC LIMIT 500").all()).results;
  return {
    reports: entries.map((entry) => ({
      key: entry.key,
      title: entry.title,
      host: entry.host,
      hidden: entry.hidden === 1,
      hidden_reason: entry.hidden_reason,
      counts: Object.fromEntries(counts.filter((row) => row.entry_key === entry.key).map((row) => [row.reason, row.n])),
      notes: notes.filter((row) => row.entry_key === entry.key).slice(0, 5).map((row) => ({ reason: row.reason, note: row.note, at: row.created_at })),
    })),
  };
}

async function admin(request, env, url) {
  const none = {};
  // A request with an Origin came from a web page, which has no business here.
  if (request.headers.has("Origin")) return json({ error: "unauthorized" }, 401, none);
  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!env.ADMIN_KEY || !(await safeEqual(token, env.ADMIN_KEY))) return json({ error: "unauthorized" }, 401, none);

  const db = env.DB;
  if (request.method === "GET" && url.pathname === "/admin/reports") return json(await adminReports(env), 200, none);
  if (request.method !== "POST") return json({ error: "not_found" }, 404, none);
  const body = await readJson(request);
  if (!body) return json({ error: "invalid_json" }, 400, none);

  if (url.pathname === "/admin/hide" || url.pathname === "/admin/restore") {
    const hide = url.pathname === "/admin/hide";
    const result = await db.prepare("UPDATE entries SET hidden = ?, hidden_reason = ? WHERE key = ?").bind(hide ? 1 : 0, hide ? "admin" : "", String(body.key)).run();
    if (!result.meta.changes) return json({ error: "not_found" }, 404, none);
    // Restoring clears the reports, otherwise the next report would hide the entry again at once.
    if (!hide) await db.prepare("DELETE FROM reports WHERE entry_key = ?").bind(String(body.key)).run();
    return json({ ok: true }, 200, none);
  }
  if (url.pathname === "/admin/ban" || url.pathname === "/admin/unban") {
    const host = typeof body.host === "string" ? body.host.toLowerCase() : "";
    if (host.length > 253 || !HOST_RE.test(host)) return json({ error: "invalid_host" }, 400, none);
    if (url.pathname === "/admin/unban") {
      await db.prepare("UPDATE feeds SET banned = 0 WHERE host = ?").bind(host).run();
      return json({ ok: true }, 200, none);
    }
    const now = new Date().toISOString();
    await db.batch([
      db.prepare("INSERT INTO feeds (host, feed_url, banned, registered_at) VALUES (?, ?, 1, ?) ON CONFLICT(host) DO UPDATE SET banned = 1").bind(host, `https://${host}${FEED_PATH}`, now),
      db.prepare("DELETE FROM reports WHERE entry_key IN (SELECT key FROM entries WHERE host = ?)").bind(host),
      db.prepare("DELETE FROM entries WHERE host = ?").bind(host),
    ]);
    return json({ ok: true }, 200, none);
  }
  return json({ error: "not_found" }, 404, none);
}

// ---- Entry points ----

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/admin/")) return await admin(request, env, url);
      const publicRoutes = { "/register": "POST", "/search": "GET", "/report": "POST", "/about": "GET" };
      const method = publicRoutes[url.pathname];
      if (!method) return json({ error: "not_found" }, 404, {});
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: PUBLIC_CORS });
      if (request.method !== method) return json({ error: "method_not_allowed" }, 405, PUBLIC_CORS);
      if (url.pathname === "/register") return await register(request, env, PUBLIC_CORS);
      if (url.pathname === "/search") return await search(url, env, PUBLIC_CORS);
      if (url.pathname === "/report") return await report(request, env, PUBLIC_CORS);
      return json({ protocol: "v1", name: "Kwankii Directory", contact: env.CONTACT ?? "" }, 200, PUBLIC_CORS);
    } catch (error) {
      // The reason goes to the log only; callers never see a stack trace.
      console.error("Directory request failed", String(error?.message ?? error));
      return json({ error: "internal" }, 500, url.pathname.startsWith("/admin/") ? {} : PUBLIC_CORS);
    }
  },

  async scheduled(_event, env) {
    const db = env.DB;
    const now = new Date();
    // Oldest attempt first, so the feeds beyond the cap get their turn on the next run.
    const feeds = (await db.prepare("SELECT host FROM feeds WHERE banned = 0 ORDER BY last_try_at IS NOT NULL, last_try_at LIMIT ?").bind(FEEDS_PER_RUN).all()).results;
    for (const { host } of feeds) {
      try {
        await syncFeed(env, host);
      } catch (error) {
        console.error("Resync failed", host, String(error?.message ?? error));
        await db.prepare("UPDATE feeds SET last_try_at = ? WHERE host = ?").bind(new Date().toISOString(), host).run();
      }
    }
    // A Worker that has not answered for 14 days is gone: its entries leave the Directory.
    const cutoff = new Date(now.getTime() - DEAD_AFTER_DAYS * 86400000).toISOString();
    const dead = "SELECT host FROM feeds WHERE COALESCE(last_ok_at, registered_at) < ?";
    await db.batch([
      db.prepare(`DELETE FROM reports WHERE entry_key IN (SELECT key FROM entries WHERE host IN (${dead}))`).bind(cutoff),
      db.prepare(`DELETE FROM entries WHERE host IN (${dead})`).bind(cutoff),
      // Counters of earlier hours and days are no longer needed.
      db.prepare("DELETE FROM limits WHERE bucket NOT LIKE ?").bind(`%@${dayOf(now)}%`),
    ]);
  },
};

export default worker;
export { feedHost, validItem };

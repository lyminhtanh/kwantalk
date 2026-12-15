// KwanTalk lesson feed: a tiny Cloudflare Worker with a KV store (ADR 0012).
// The home lab publishes finished lessons to it with a write key, and the KwanTalk app reads one learner's
// lessons as a JSON Feed 1.1 with that learner's feed token.
//
// Bindings and vars: FEED (KV namespace), PUBLISH_KEY (secret), ALLOWED_ORIGINS (comma separated).
// KV keys: "t:<sha256 of token>" -> owner id, "i:<owner id>" -> { updated, items: [...] } newest first.
// Audio blobs: "tts:<en|vi>:<sha256(normalized sentence)>" -> mp3 bytes (25 MiB KV value limit).

const MAX_ITEMS = 50;
const MAX_ITEM_BYTES = 64 * 1024;
const MAX_SENTENCES = 200;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const OWNER_RE = /^[A-Za-z0-9_-]{8,64}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const TTS_RE = /^tts:(en|vi):([a-f0-9]{64})$/;

const encoder = new TextEncoder();

async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const bearer = (request) => (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");

function reply(body, status, headers = {}) {
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

/** One missing, wrong or revoked token always looks the same. */
const unauthorized = (headers) => reply({ error: "unauthorized" }, 401, headers);

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, if-none-match",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Expose-Headers": "etag, last-modified",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function validItem(item) {
  if (!item || typeof item !== "object") return false;
  if (typeof item.id !== "string" || !item.id || item.id.length > 100) return false;
  if (typeof item.title !== "string" || !item.title || item.title.length > 300) return false;
  if (typeof item.date_published !== "string") return false;
  if (item.url !== undefined && typeof item.url !== "string") return false;
  const sentences = item._kwankii?.sentences;
  if (!Array.isArray(sentences) || !sentences.length || sentences.length > MAX_SENTENCES) return false;
  return sentences.every((pair) => typeof pair?.en === "string" && pair.en.trim() && typeof pair.vi === "string" && pair.vi.trim()
    && (pair.en_audio_key === undefined || TTS_RE.test(pair.en_audio_key))
    && (pair.vi_audio_key === undefined || TTS_RE.test(pair.vi_audio_key)));
}

const audioKeysOf = (items) => new Set(items.flatMap((item) => (item._kwankii?.sentences ?? []).flatMap((s) => [s.en_audio_key, s.vi_audio_key]).filter(Boolean)));

/** Deletes audio blobs dropped by an item eviction/replace, unless another owner's item still uses them. */
async function gcAudio(env, droppedKeys) {
  if (!droppedKeys.size || typeof env.FEED.list !== "function") return;
  const referenced = new Set();
  let cursor;
  do {
    const page = await env.FEED.list({ prefix: "i:", cursor });
    for (const { name } of page.keys) {
      const stored = await env.FEED.get(name, "json").catch(() => null);
      for (const key of audioKeysOf(stored?.items ?? [])) referenced.add(key);
    }
    cursor = page.complete ? undefined : page.cursor;
  } while (cursor);
  for (const key of droppedKeys) if (!referenced.has(key)) await env.FEED.delete(key);
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

async function publishRoutes(request, env, url) {
  if (!env.PUBLISH_KEY || !safeEqual(bearer(request), env.PUBLISH_KEY)) return unauthorized({});

  // PUT /tokens { token_hash, owner }: registers a learner's token. DELETE /tokens/<hash> revokes it.
  if (url.pathname === "/tokens" && request.method === "PUT") {
    const body = await readJson(request);
    if (!HASH_RE.test(body?.token_hash ?? "") || !OWNER_RE.test(body?.owner ?? "")) return reply({ error: "invalid_token_record" }, 400);
    await env.FEED.put(`t:${body.token_hash}`, body.owner);
    return reply({ ok: true }, 200);
  }
  const revoke = /^\/tokens\/([a-f0-9]{64})$/.exec(url.pathname);
  if (revoke && request.method === "DELETE") {
    await env.FEED.delete(`t:${revoke[1]}`);
    return reply({ ok: true }, 200);
  }

  // PUT /items/<owner> { item }: adds or replaces one lesson, keeping the newest 50.
  const publish = /^\/items\/([A-Za-z0-9_-]{8,64})$/.exec(url.pathname);
  if (publish && request.method === "PUT") {
    const raw = await request.text();
    if (raw.length > MAX_ITEM_BYTES) return reply({ error: "item_too_large" }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply({ error: "invalid_json" }, 400);
    }
    if (!validItem(body?.item)) return reply({ error: "invalid_item" }, 400);
    const key = `i:${publish[1]}`;
    const current = (await env.FEED.get(key, "json")) ?? { items: [] };
    const items = [body.item, ...current.items.filter((item) => item.id !== body.item.id)]
      .sort((a, b) => String(b.date_published).localeCompare(String(a.date_published)))
      .slice(0, MAX_ITEMS);
    await env.FEED.put(key, JSON.stringify({ updated: new Date().toISOString(), items }));
    const keptKeys = audioKeysOf(items);
    await gcAudio(env, new Set([...audioKeysOf(current.items)].filter((k) => !keptKeys.has(k))));
    return reply({ ok: true, count: items.length }, 200);
  }

  // PUT /tts/<lang>/<hash>: stores one mp3 blob (home lab, publish key, no Origin).
  const ttsPut = /^\/tts\/(en|vi)\/([a-f0-9]{64})$/.exec(url.pathname);
  if (ttsPut && request.method === "PUT") {
    const data = await request.arrayBuffer();
    if (data.byteLength > MAX_AUDIO_BYTES) return reply({ error: "audio_too_large" }, 413);
    if (!data.byteLength) return reply({ error: "audio_empty" }, 400);
    await env.FEED.put(`tts:${ttsPut[1]}:${ttsPut[2]}`, data);
    return reply({ ok: true }, 200);
  }
  return reply({ error: "not_found" }, 404);
}

async function readFeed(request, env, origin, headers) {
  const token = bearer(request);
  if (!token) return unauthorized(headers);
  const owner = await env.FEED.get(`t:${await sha256(token)}`);
  if (!owner) return unauthorized(headers);
  const stored = (await env.FEED.get(`i:${owner}`, "json")) ?? { updated: new Date(0).toISOString(), items: [] };
  const etag = `"${(await sha256(`${stored.updated}|${stored.items.length}|${stored.items[0]?.id ?? ""}`)).slice(0, 32)}"`;
  const lastModified = new Date(stored.updated).toUTCString();
  const conditional = { ...headers, ETag: etag, "Last-Modified": lastModified, "Cache-Control": "private, no-cache" };
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers: conditional });
  const feed = {
    version: "https://jsonfeed.org/version/1.1",
    title: "JP Tutor",
    home_page_url: origin,
    items: stored.items,
  };
  return reply(feed, 200, { ...conditional, "Content-Type": "application/feed+json" });
}

async function readAudio(request, env, key) {
  const token = bearer(request);
  const isPublish = env.PUBLISH_KEY && safeEqual(token, env.PUBLISH_KEY);
  const owner = token && !isPublish ? await env.FEED.get(`t:${await sha256(token)}`) : null;
  if (!isPublish && !owner) return reply({ error: "unauthorized" }, 401);
  const data = await env.FEED.get(key, "arrayBuffer");
  if (!data) return reply({ error: "not_found" }, 404);
  return new Response(data, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=86400" } });
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") ?? "";

    // The home lab calls these without an Origin header. They are never open to browsers.
    if (url.pathname.startsWith("/items/") || url.pathname.startsWith("/tokens") || (url.pathname.startsWith("/tts/") && request.method === "PUT")) {
      if (origin) return unauthorized({});
      return publishRoutes(request, env, url);
    }

    const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    if (!origin || !allowed.includes(origin)) return reply({ error: "origin_not_allowed" }, 403);
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method === "GET" && url.pathname === "/feed") return readFeed(request, env, origin, headers);
    const ttsGet = /^\/tts\/(en|vi)\/([a-f0-9]{64})$/.exec(url.pathname);
    if (request.method === "GET" && ttsGet) {
      const res = await readAudio(request, env, `tts:${ttsGet[1]}:${ttsGet[2]}`);
      if (res.status === 401) return unauthorized(headers);
      if (res.status === 200) for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }
    return reply({ error: "not_found" }, 404, headers);
  },
};

export default worker;
export { MAX_ITEMS };

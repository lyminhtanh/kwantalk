// Kwankii cloud voice: a tiny Cloudflare Worker that turns English text into MP3 with Workers AI.
// It runs in the learner's own Cloudflare account and uses the AI binding, so no API token is needed.
// Secrets and vars: APP_KEY (required secret), ALLOWED_ORIGINS (comma separated, required).

const MODEL = "@cf/deepgram/aura-1";
const SPEAKERS = ["angus", "asteria", "arcas", "orion", "orpheus", "athena", "luna", "zeus", "perseus", "helios", "hera", "stella"];
const DEFAULT_SPEAKER = "asteria";
const MAX_CHARS = 500;

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const worker = {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") ?? "";
    const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    if (!origin || !allowed.includes(origin)) return json({ error: "origin_not_allowed" }, 403, {});
    const cors = corsHeaders(origin);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!env.APP_KEY || !safeEqual(token, env.APP_KEY)) return json({ error: "unauthorized" }, 401, cors);

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, model: MODEL }, 200, cors);
    if (request.method !== "POST" || url.pathname !== "/tts") return json({ error: "not_found" }, 404, cors);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400, cors);
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > MAX_CHARS) return json({ error: "invalid_text", max: MAX_CHARS }, 400, cors);
    const speaker = SPEAKERS.includes(body?.speaker) ? body.speaker : DEFAULT_SPEAKER;

    try {
      const result = await env.AI.run(MODEL, { text, speaker, encoding: "mp3" }, { returnRawResponse: true });
      const audio = result instanceof Response ? result.body : result;
      return new Response(audio, { status: 200, headers: { ...cors, "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=31536000" } });
    } catch (error) {
      const message = String(error?.message ?? error);
      // 4006 is Workers AI's "daily free allocation used up" error.
      if (message.includes("4006")) return json({ error: "quota_exhausted" }, 429, cors);
      console.error("Workers AI call failed", message);
      return json({ error: "upstream_failed" }, 502, cors);
    }
  },
};

export default worker;
export { SPEAKERS, DEFAULT_SPEAKER };

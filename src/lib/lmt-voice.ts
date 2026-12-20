import { langBase, type PrefetchResult } from "./speech/engine";

const origin = process.env.NEXT_PUBLIC_EDGE_VOICE_ORIGIN || "https://lmt.tail1c7e46.ts.net:10443";
const storageKey = "kwantalk.edge.device";
const pending = new Map<string, Promise<Blob>>();

export function linkedDevice(): { device: string; token: string } | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (origin && saved?.origin === origin && saved.token && saved.device) return saved;
  } catch { /* Storage can be disabled. */ }
}

async function request(route: string, token: string, body: object) {
  if (!origin?.startsWith("https://")) throw new Error("Missing Edge Voice HTTPS origin");
  const response = await fetch(new URL("/voice/" + route, origin), {
    method: "POST", redirect: "error", cache: "no-store",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(route === "connect" ? 10000 : 30000),
  });
  if (!response.ok) throw new Error("Edge Voice " + response.status);
  return response;
}

export async function connectDevice(code: string) {
  const { token, device } = await (await request("connect", code, {})).json();
  if (!token || !device) throw new Error("Invalid device");
  localStorage.setItem(storageKey, JSON.stringify({ origin, device, token }));
}

async function locationFor(text: string, lang: string, device: string) {
  const bytes = new TextEncoder().encode(JSON.stringify([device, lang, text]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return new URL("/edge-audio/v1/" + Array.from(hash, b => b.toString(16).padStart(2, "0")).join(""), location.origin).href;
}

export async function hasLmtClip(text: string, language: string) {
  const link = linkedDevice();
  if (!link || !text.trim()) return false;
  const cache = await caches.open("kwantalk-edge-v1");
  return Boolean(await cache.match(await locationFor(text, langBase(language), link.device)));
}

export async function lmtClip(text: string, language: string, cachedOnly = false) {
  const link = linkedDevice();
  const lang = langBase(language);
  if (!link || !["en", "vi"].includes(lang) || !text.trim()) return;
  const key = await locationFor(text, lang, link.device);
  const cache = await caches.open("kwantalk-edge-v1");
  const hit = await cache.match(key);
  if (hit) return hit.blob();
  if (cachedOnly) return;
  const current = pending.get(key);
  if (current) return current;
  const task = request("clip", link.token, { text, lang }).then(async response => {
    const blob = await response.blob();
    if (!blob.size || blob.type !== "audio/mpeg") throw new Error("Invalid audio");
    await cache.put(key, new Response(blob));
    return blob;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

export async function downloadLmt(sentences: string[], lang: string, progress: (done: number, total: number) => void, signal?: AbortSignal) {
  const texts = [...new Set(sentences.filter(text => text.trim()))];
  const result: PrefetchResult = { total: texts.length, fetched: 0, alreadyStored: 0, stoppedBy: null };
  for (const text of texts) {
    if (signal?.aborted) { result.stoppedBy = "cancelled"; break; }
    try {
      if (await hasLmtClip(text, lang)) result.alreadyStored++;
      else if (await lmtClip(text, lang)) result.fetched++;
      else throw new Error("Unsupported voice");
    } catch {
      result.stoppedBy = navigator.onLine ? "error" : "offline";
      break;
    }
    progress(result.fetched + result.alreadyStored, texts.length);
  }
  return result;
}

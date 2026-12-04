import { normalizeWorkerUrl } from "./speech/cloud";

// Moves the Worker URL and app key to another device through a link (ADR 0010). They travel in the URL
// fragment, which browsers never send to a server, and the app removes it from the address bar on arrival.
const PREFIX = "#cloud=";

const toBase64Url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (value: string) => new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0)));

export function makeCloudLink(origin: string, url: string, key: string): string {
  return `${origin}/settings${PREFIX}${toBase64Url(JSON.stringify({ u: url, k: key }))}`;
}

/** Reads a cloud link fragment. Returns null for anything that is not a well-formed link. */
export function readCloudLink(hash: string): { url: string; key: string } | null {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(hash.slice(PREFIX.length))) as { u?: unknown; k?: unknown };
    if (typeof parsed.u !== "string" || typeof parsed.k !== "string" || !parsed.k) return null;
    const url = normalizeWorkerUrl(parsed.u);
    return url ? { url, key: parsed.k } : null;
  } catch {
    return null;
  }
}

// KwanTalk offline support.
// Pages and the files they need are kept as one consistent set: whenever the app is online, the shell is
// refreshed in the background (each page's HTML plus every /_next/static file it references), and files
// the previous shell referenced are removed while runtime-cached lazy chunks are kept (ADR 0040). So
// after a deploy the offline copy never mixes HTML with missing JS.
// The app deploys at the root (Vercel) and under a subpath (GitHub Pages, /kwantalk): every path below
// is derived from this worker's own scope, never hardcoded to "/" (ADR 0043). CACHE_NAME carries the
// build version stamped by scripts/build-pwa.mjs at build time, so a new deploy's activate step
// deletes the previous deploy's cache instead of leaving it to compete with the new shell.
const CACHE_NAME = "kwantalk-shell-210e7fa907d9";
const SCOPE = new URL(self.registration?.scope ?? self.location.href).pathname;
const BASE = SCOPE.endsWith("/") ? SCOPE.slice(0, -1) : SCOPE;
const at = (path) => `${BASE}${path.startsWith("/") ? path : `/${path}`}`;
const PAGES = ["", "/import", "/my-lessons", "/settings", "/schedule", "/cloud-voice", "/about", "/terms"].map(at);
const EXTRA = ["/offline.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png", "/icons/apple-touch-icon.png", "/icon.svg"].map(at);
const STATIC_PREFIX = `${BASE}/_next/static/`;
const ICONS_PREFIX = `${BASE}/icons/`;
const OFFLINE_PAGE = at("/offline.html");
const SHELL_MANIFEST = at("/shell-manifest.json");
const REFRESH_EVERY_MS = 5 * 60 * 1000;
let lastRefresh = 0;
let refreshing = null;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function assetsIn(html) {
  const found = new Set();
  const pattern = new RegExp(`["'(]((?:${escapeRegExp(BASE)})?/_next/static/[^"'()\\s\\\\]+)`, "g");
  for (const match of html.matchAll(pattern)) found.add(match[1]);
  return [...found];
}

async function fetchPage(path) {
  // Prefer the spelling this deploy serves directly: a redirect-followed response stored in the
  // Cache API cannot be served for a navigation later (the browser fails it with ERR_FAILED).
  // The Pages export redirects /import → /import/ (trailingSlash) while the Vercel build serves
  // the bare route, so probe both spellings and keep the response that arrived without a redirect.
  const twin = path.endsWith("/") ? path.slice(0, -1) : `${path}/`;
  for (const url of [path, twin]) {
    const response = await fetch(url, { cache: "no-store", credentials: "same-origin" });
    if (response.ok && !response.redirected) {
      return { path, url, response, html: await response.clone().text() };
    }
  }
  throw new Error(`could not fetch ${path} without a redirect`);
}

async function refreshShell() {
  const cache = await caches.open(CACHE_NAME);
  const pages = await Promise.all(PAGES.map(fetchPage));
  const needed = new Set(pages.flatMap((page) => assetsIn(page.html)));
  // Store every file first, and only then the HTML that points at them.
  await Promise.all([...needed].map(async (asset) => {
    if (await cache.match(asset)) return;
    const response = await fetch(asset, { credentials: "same-origin" });
    if (response.ok) await cache.put(asset, response);
  }));
  await Promise.all(pages.map(async (page) => {
    // Store under the final URL (the one offline navigation requests) and under the requested
    // path, so both the bare and trailing-slash spellings hit.
    await cache.put(page.url, page.response.clone());
    if (page.url !== page.path) await cache.put(page.path, page.response.clone());
  }));
  await Promise.all(EXTRA.map((path) => cache.add(path).catch(() => undefined)));
  // Remove only assets the previous shell referenced: lazy chunks loaded at
  // runtime (for example the cloud-voice feature package) are cached by the
  // fetch handler below and must survive a refresh, or stored-clip playback
  // breaks the moment the device goes offline (ADR 0040).
  const previous = await cache.match(SHELL_MANIFEST).then(async (r) => {
    if (!r) return new Set();
    const list = await r.json().catch(() => null);
    return new Set(Array.isArray(list) ? list : []);
  }).catch(() => new Set());
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith(STATIC_PREFIX) && previous.has(path) && !needed.has(path)) await cache.delete(request);
  }
  await cache.put(SHELL_MANIFEST, new Response(JSON.stringify([...needed]), { headers: { "Content-Type": "application/json" } }));
  lastRefresh = Date.now();
}

function refreshSoon(force) {
  if (refreshing || (!force && Date.now() - lastRefresh < REFRESH_EVERY_MS)) return refreshing;
  refreshing = refreshShell()
    .catch(() => undefined)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

self.addEventListener("install", (event) => {
  event.waitUntil(refreshShell().catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME && key.startsWith("kwankii-shell-") || key !== CACHE_NAME && key.startsWith("kwantalk-shell-")).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "refresh-shell") event.waitUntil(refreshSoon(true));
});

async function offlinePage(request) {
  const url = new URL(request.url);
  const cache = await caches.open(CACHE_NAME);
  // Never answer one page with another page's HTML: the app would start on the wrong screen.
  // Try the path as requested, then its trailing-slash twin: the Pages export is built with
  // trailingSlash while the Vercel build serves the bare route.
  const candidates = [url.pathname, url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : `${url.pathname}/`];
  for (const candidate of candidates) {
    const hit = await cache.match(candidate);
    if (hit) return hit;
  }
  return (await cache.match(OFFLINE_PAGE)) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          event.waitUntil(refreshSoon(false));
          return response;
        })
        .catch(() => offlinePage(request)),
    );
    return;
  }

  if (url.pathname.startsWith(STATIC_PREFIX) || url.pathname.startsWith(ICONS_PREFIX)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      })),
    );
  }
});

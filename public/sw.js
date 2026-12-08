// KwanTalk offline support.
// Pages and the files they need are kept as one consistent set: whenever the app is online, the shell is
// refreshed in the background (each page's HTML plus every /_next/static file it references), and files
// the previous shell referenced are removed while runtime-cached lazy chunks are kept (ADR 0039). So
// after a deploy the offline copy never mixes HTML with missing JS.
const CACHE_NAME = "kwantalk-shell-v1";
const PAGES = ["/", "/import", "/my-lessons", "/settings", "/cloud-voice", "/about", "/terms"];
const EXTRA = ["/offline.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icon.svg"];
const REFRESH_EVERY_MS = 5 * 60 * 1000;
let lastRefresh = 0;
let refreshing = null;

function assetsIn(html) {
  const found = new Set();
  for (const match of html.matchAll(/["'(](\/_next\/static\/[^"'()\s\\]+)/g)) found.add(match[1]);
  return [...found];
}

async function refreshShell() {
  const cache = await caches.open(CACHE_NAME);
  const pages = await Promise.all(PAGES.map(async (path) => {
    const response = await fetch(path, { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) throw new Error(`could not fetch ${path}`);
    return { path, response, html: await response.clone().text() };
  }));
  const needed = new Set(pages.flatMap((page) => assetsIn(page.html)));
  // Store every file first, and only then the HTML that points at them.
  await Promise.all([...needed].map(async (asset) => {
    if (await cache.match(asset)) return;
    const response = await fetch(asset, { credentials: "same-origin" });
    if (response.ok) await cache.put(asset, response);
  }));
  await Promise.all(pages.map((page) => cache.put(page.path, page.response)));
  await Promise.all(EXTRA.map((path) => cache.add(path).catch(() => undefined)));
  // Remove only assets the previous shell referenced: lazy chunks loaded at
  // runtime (for example the cloud-voice feature package) are cached by the
  // fetch handler below and must survive a refresh, or stored-clip playback
  // breaks the moment the device goes offline (ADR 0039).
  const previous = await cache.match("/shell-manifest.json").then(async (r) => {
    if (!r) return new Set();
    const list = await r.json().catch(() => null);
    return new Set(Array.isArray(list) ? list : []);
  }).catch(() => new Set());
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/_next/static/") && previous.has(path) && !needed.has(path)) await cache.delete(request);
  }
  await cache.put("/shell-manifest.json", new Response(JSON.stringify([...needed]), { headers: { "Content-Type": "application/json" } }));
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
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME && key.startsWith("kwankii-shell-")).map((key) => caches.delete(key))))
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
  return (await cache.match(url.pathname)) || (await cache.match("/offline.html")) || Response.error();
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

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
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

// KwanTalk offline support.
// Pages and the files they need are kept as one consistent set: whenever the app is online, the shell is
// refreshed in the background (each page's HTML plus every /_next/static file it references), and files
// the previous shell referenced are removed while runtime-cached lazy chunks are kept (ADR 0040). So
// after a deploy the offline copy never mixes HTML with missing JS.
// The app deploys at the root (Vercel) and under a subpath (GitHub Pages, /kwantalk): every path below
// is derived from this worker's own scope, never hardcoded to "/" (ADR 0043). CACHE_NAME carries the
// build version stamped by scripts/build-pwa.mjs at build time, so a new deploy's activate step
// deletes the previous deploy's cache instead of leaving it to compete with the new shell.
const CACHE_NAME = "kwantalk-shell-56f59ac82e24";

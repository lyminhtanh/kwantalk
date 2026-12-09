// Stamps the subpath-aware PWA files for the current build (ADR 0043).
// Run via `node scripts/build-pwa.mjs` (wired into `prebuild`); `--check` fails when the committed
// files are stale. The service worker derives every path from its own scope at runtime, so the only
// build-time work for it is stamping CACHE_NAME with the build version: a new deploy then deletes
// the previous deploy's cache in `activate`. The manifest is static JSON, so its id/start_url/
// scope/icons/shortcuts are prefixed with the base path of this build ("" for Vercel, "/kwantalk"
// for the Pages export, from PAGES_STATIC/PAGES_BASE_PATH — the same env next.config.ts reads).
// Build version: PWA_BUILD_VERSION, else GITHUB_SHA, else the short git HEAD, else "dev".

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const VERSION_TOKEN = "__PWA_BUILD_VERSION__";

export function buildVersion(env = process.env) {
  if (env.PWA_BUILD_VERSION) return env.PWA_BUILD_VERSION;
  if (env.GITHUB_SHA) return env.GITHUB_SHA.slice(0, 12);
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { encoding: "utf8" }).trim() || "dev";
  } catch {
    return "dev";
  }
}

/** Base path for this build, mirroring next.config.ts: Pages export gets PAGES_BASE_PATH. */
export function basePath(env = process.env) {
  if (env.PAGES_STATIC !== "1") return "";
  const raw = env.PAGES_BASE_PATH ?? "/kwantalk";
  return raw.endsWith("/") ? raw.slice(0, -1) : raw;
}

/** Stamp the cache version into the service worker source. */
export function renderServiceWorker(source, version) {
  if (!source.includes(VERSION_TOKEN)) throw new Error("sw.js has no build-version token to stamp");
  return source.replaceAll(VERSION_TOKEN, version);
}

/** Prefix every root-relative manifest URL with the build's base path (no-op at the root). */
export function renderManifest(manifest, base) {
  const at = (path) => `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const out = { ...manifest };
  if (typeof out.id === "string") out.id = at(out.id);
  if (typeof out.start_url === "string") out.start_url = at(out.start_url);
  if (typeof out.scope === "string") out.scope = at(out.scope) === `${base}` ? `${base}/` : at(out.scope);
  if (Array.isArray(out.icons)) out.icons = out.icons.map((icon) => ({ ...icon, src: at(icon.src) }));
  if (Array.isArray(out.shortcuts)) out.shortcuts = out.shortcuts.map((s) => ({ ...s, url: at(s.url) }));
  return out;
}

const ROOT = new URL("..", import.meta.url);
const SW_PATH = new URL("public/sw.js", ROOT);
const MANIFEST_PATH = new URL("public/manifest.webmanifest", ROOT);

// The committed manifest is the root (Vercel) rendering. Un-prefix the known subpath, if a Pages
// build stamped it into the working tree, to recover the template before re-rendering.
function manifestTemplate(current) {
  const strip = (path) => (path.startsWith("/kwantalk/") ? path.slice("/kwantalk".length) : path);
  const out = { ...current };
  for (const key of ["id", "start_url", "scope"]) if (typeof out[key] === "string") out[key] = strip(out[key]);
  if (Array.isArray(out.icons)) out.icons = out.icons.map((i) => ({ ...i, src: strip(i.src) }));
  if (Array.isArray(out.shortcuts)) out.shortcuts = out.shortcuts.map((s) => ({ ...s, url: strip(s.url) }));
  return out;
}

function unstamp(source) {
  return source.replace(/kwantalk-shell-[A-Za-z0-9._-]+/, `kwantalk-shell-${VERSION_TOKEN}`);
}

function main() {
  const check = process.argv.includes("--check");
  const base = basePath();
  const version = buildVersion();
  const swSource = readFileSync(SW_PATH, "utf8");
  const renderedSw = renderServiceWorker(unstamp(swSource), version);
  const currentManifestText = readFileSync(MANIFEST_PATH, "utf8");
  const currentManifest = JSON.parse(currentManifestText);
  const renderedManifest = renderManifest(manifestTemplate(currentManifest), base);
  const renderedManifestText = `${JSON.stringify(renderedManifest, null, 2)}\n`;

  if (check) {
    // Accept either known rendering (root or Pages subpath): a Pages build stamps the subpath into
    // the working tree, and the next root build's prebuild re-renders it. Drift from both fails.
    const template = manifestTemplate(currentManifest);
    const matches = (b) => JSON.stringify(renderManifest(template, b), null, 2) === JSON.stringify(currentManifest, null, 2);
    if (unstamp(renderedSw) !== unstamp(swSource) || !(matches("") || matches("/kwantalk"))) {
      console.error("PWA files are out of date. Run: node scripts/build-pwa.mjs");
      process.exit(1);
    }
    console.log("PWA files are current");
    return;
  }
  writeFileSync(SW_PATH, renderedSw);
  writeFileSync(MANIFEST_PATH, renderedManifestText);
  console.log(`PWA files stamped (base="${base || "/"}", version=${version})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

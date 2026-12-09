import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { basePath, buildVersion, renderManifest, renderServiceWorker, VERSION_TOKEN } from "../../scripts/build-pwa.mjs";

const ROOT = new URL("../../", import.meta.url);
const sw = readFileSync(new URL("public/sw.js", ROOT), "utf8");
const manifest = JSON.parse(readFileSync(new URL("public/manifest.webmanifest", ROOT), "utf8"));

test("pwa base path follows the Pages env, root otherwise (ADR 0043)", () => {
  assert.equal(basePath({}), "");
  assert.equal(basePath({ PAGES_STATIC: "1" }), "/kwantalk");
  assert.equal(basePath({ PAGES_STATIC: "1", PAGES_BASE_PATH: "/kwantalk/" }), "/kwantalk");
  assert.equal(basePath({ PAGES_STATIC: "0", PAGES_BASE_PATH: "/kwantalk" }), "");
});

test("build version prefers explicit env, then the CI sha", () => {
  assert.equal(buildVersion({ PWA_BUILD_VERSION: "v9" }), "v9");
  assert.equal(buildVersion({ GITHUB_SHA: "abcdef0123456789" }), "abcdef012345");
  assert.match(buildVersion({}), /^[\w.-]+$/);
});

test("manifest rendering prefixes every url for Pages and is a no-op at root", () => {
  assert.deepEqual(renderManifest(manifest, ""), manifest);
  const pages = renderManifest(manifest, "/kwantalk");
  assert.equal(pages.start_url, "/kwantalk/");
  assert.equal(pages.scope, "/kwantalk/");
  assert.equal(pages.id, "/kwantalk/");
  assert.ok(pages.icons.every((i) => i.src.startsWith("/kwantalk/")));
  assert.ok(pages.shortcuts.every((s) => s.url.startsWith("/kwantalk/")));
});

test("service worker stamps the build version into the cache name", () => {
  // The committed sw.js may already carry a stamped version from a previous build; normalise it back.
  const template = sw.replace(/kwantalk-shell-[A-Za-z0-9._-]+/, `kwantalk-shell-${VERSION_TOKEN}`);
  const stamped = renderServiceWorker(template, "abc123");
  assert.match(stamped, /const CACHE_NAME = "kwantalk-shell-abc123";/);
  assert.ok(!stamped.includes(VERSION_TOKEN));
});

test("service worker derives paths from its scope, never hardcodes the root", () => {
  assert.match(sw, /self\.registration\?\.scope/);
  assert.ok(!sw.includes('"/_next/static/"'), "no root-hardcoded static prefix");
  assert.ok(!sw.includes('cache.match("/offline.html")'), "no root-hardcoded offline page");
  assert.ok(!sw.includes('cache.match("/shell-manifest.json")'), "no root-hardcoded shell manifest lookup");
  assert.match(sw, /startsWith\("kwankii-shell-"\)/, "previous deploys' caches are deleted on activate");
  assert.match(sw, /!response\.redirected/, "pages are cached from the spelling served without a redirect, so they stay servable offline");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCKS, visibleBlocks, visibleTiers, validWorker } from "./visibility.ts";

// Expected values are ADR 0037/0070/0071 literals, not mirrors of the impl.
const fresh = { cloud: { url: "", key: "", enabled: false }, backend: "off", feedSources: 0, hasSnapshot: false, isIntermediaryHost: false, speechSupported: true };
const publishOnly = { ...fresh, cloud: { url: "https://worker.test", key: "k", enabled: false } };
const drive = { ...publishOnly, backend: "google-drive" };
const labels = { "settings.themeLabel": "Chế độ giao diện", "theme.dark": "Tối", "voice.enLabel": "Giọng tiếng Anh", "settings.appVersion": "Phiên bản · version · about · giới thiệu", "settings.recentChangesTitle": "Thay đổi gần đây" };

test("ADR0037 fresh profile: exactly core tiers, no Advanced/Cloudflare/QR/Drive/Feed/sync-enable/delete-remote", () => {
  const v = visibleBlocks(fresh, "");
  assert.deepEqual(visibleTiers(fresh, ""), ["learning", "appearance", "data", "danger", "footer"]);
  for (const absent of ["cloudflare", "qr", "drive-sync", "feed", "delete-worker", "delete-drive", "snapshot", "local-folder"]) assert.ok(!v.includes(absent), absent);
  for (const present of ["voice", "keep-awake", "theme", "language", "pwa", "about", "backup", "clear-voice"]) assert.ok(v.includes(present), present);
  assert.ok(!v.includes("speech-unsupported")); // speechSupported true
  assert.ok(visibleBlocks({ ...fresh, speechSupported: false }, "").includes("speech-unsupported"));
});

test("ADR0037 publish-only Worker (enabled:false, valid url+key): Cloudflare + QR visible", () => {
  assert.equal(validWorker(publishOnly), true);
  const v = visibleBlocks(publishOnly, "");
  assert.ok(v.includes("cloudflare") && v.includes("qr") && v.includes("delete-worker"));
});

test("ADR0037 invalid Worker (non-https / missing key): no CF/QR/delete-remote; danger keeps clear-voice; backup always", () => {
  for (const cloud of [{ url: "http://worker.test", key: "k", enabled: true }, { url: "https://worker.test", key: "", enabled: false }, { url: "", key: "", enabled: false }]) {
    const v = visibleBlocks({ ...fresh, cloud }, "");
    assert.ok(!v.includes("cloudflare") && !v.includes("qr") && !v.includes("delete-worker"));
    assert.ok(v.includes("clear-voice") && v.includes("backup"));
  }
});

test("ADR0037 Drive active: Drive visible, Worker-sync hidden (exactly one backend)", () => {
  const v = visibleBlocks(drive, "");
  assert.ok(v.includes("drive-sync") && v.includes("delete-drive"));
  assert.ok(!v.includes("sync-worker"));
});

test("ADR0037 Worker saved via assistant, backend off: Worker-sync visible", () => {
  assert.ok(visibleBlocks(publishOnly, "").includes("sync-worker"));
  assert.ok(visibleBlocks({ ...fresh, backend: "cloudflare" }, "").includes("sync-worker"));
});

test("ADR0037 hidden not deleted: query/predicate evaluation never mutates prefs", () => {
  const p = structuredClone(publishOnly);
  visibleBlocks(p, "giao diện", labels);
  assert.deepEqual(p, publishOnly);
});

test("ADR0070 search: 'giao diện' -> only Appearance rows; 'toi' matches 'Tối'; clearing restores predicate set", () => {
  assert.deepEqual(visibleBlocks(fresh, "giao diện", labels), ["theme", "language"]);
  assert.deepEqual(visibleTiers(fresh, "giao diện", labels), ["appearance"]);
  assert.ok(visibleBlocks(fresh, "toi", labels).includes("theme"));
  assert.ok(visibleBlocks(fresh, "", labels).includes("voice"));
  // orphan-note rule: empty-query notes ride predicates; no-match query empties all
  assert.deepEqual(visibleBlocks(fresh, "zzz-khong-co-xyz", labels), []);
});

test("ADR0071: no-match -> empty result (reset button shown by page); reset = empty query restores full set", () => {
  assert.equal(visibleBlocks(fresh, "zzz", labels).length, 0);
  assert.ok(visibleBlocks(fresh, "", labels).length > 10);
});

test("ADR0077 footer: matches hidden keywords phiên bản/version/about via appVersion label, counts visible", () => {
  for (const q of ["phiên bản", "version", "about"]) assert.ok(visibleBlocks(fresh, q, labels).includes("app-footer"), q);
});

test("registry shape: unique ids, every block has tier+predicate", () => {
  assert.equal(new Set(BLOCKS.map((b) => b.id)).size, BLOCKS.length);
  for (const b of BLOCKS) { assert.ok(b.tier && typeof b.predicate === "function" && b.id); }
});

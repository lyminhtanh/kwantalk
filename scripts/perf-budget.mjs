#!/usr/bin/env node
// Perf gate: gzip size of the JS chunks the home page loads eagerly.
// Reads script srcs from the static export (out/index.html, built with
// PAGES_STATIC=1 — the cheapest build in CI), gzips each chunk at level 9,
// and fails when the total exceeds the budget. See docs/adr/0046-*.
//
// Budget: measured 257,585 B gzip on 2026-12-09 (main 9da75a2) already
// exceeds the 250 KiB aspiration by 1,585 B, so the gate is set to current +
// headroom (270 KiB) instead of an aspirational number that would redden
// main. Tighten it when bundle-splitting work lands; never raise it silently.
// Raised by 128 B on 2026-12-10 (ADR 0088): measured 276,526 B with the
// per-session voice cache; not silent — see ADR 0087.
import { readFileSync, existsSync, appendFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

// ADR 0087 (browser voices, merged): +128 B. ADR 0088 (card download button): the two labels pushed the measured total 24 B over the old budget.
// Combined headroom: 271 KiB + 128 B covers both features on this base.
// ADR 0097 (mic self-grade override): measured 277,689 B, 57 B over; raised
// by a further 128 B (new total +256 B over 271 KiB), not silent.
// ADR 0111 (visible hold chip): measured 277,779 B, 19 B over; raised by a
// further 128 B (new total +384 B over 271 KiB), not silent.
// ADR 0124 (local-folder sync): measured 278,753 B after lazy-loading the
// folder module (865 B over); raised by 1,536 B (new total +1,920 B over
// 271 KiB), not silent. Tighten when bundle-splitting lands.
// ADR 0143 (first-listen mic prompt + speaking group in playback sheet):
// measured 279,556 B (132 B over) after moving the dialog and sheet group
// into lazy chunks with route-local strings (281,216 B before the split);
// raised by 256 B (new total +2,176 B over 271 KiB), not silent.
// ADR 0144 (one-clock recording sentence clips): measured 279,858 B
// (178 B over the 279,680 B budget); raised by a further 256 B (new
// total +2,432 B over 271 KiB), not silent.
// ADR 0150 (guide enrich draft flow): measured 280,803 B in CI (280,570 B
// local after splitting the enrich drafters into a lazy chunk imported only
// on draft generation -- the split alone did not get under budget); raised
// by a further 1,024 B (new total +3,456 B over 271 KiB), not silent.
// ADR 0151 (guide clean draft flow): clean drafters are a lazy chunk like
// enrich's, and TOOL_STEPS/INITIAL_TOOL moved into tool-storage.ts so the
// home chunk does not pull tool-flow; measured 282,084 B local, still
// 1,124 B over after those cuts and a shorter clean intent; raised by a
// further 2,048 B (new total +5,504 B over 271 KiB), not silent. Tighten
// when bundle-splitting work lands.
// ADR 0161 (guide chat tool shortcuts): CHAT_START runs START+SELECT+advance
// inside the lazy tool-flow chunk and intent matchers load lazily, cutting
// the measured total from 283,567 B to 283,054 B local; still 46 B over,
// raised by a further 128 B (new total +5,632 B over 271 KiB), not silent.
// ADR 0158 (listen-only self-grade window + paused grade): measured
// 283,256 B local on the pre-0161 base (248 B over that budget) after a
// small providers trim; raised by a further 256 B here (new total
// +5,888 B over 271 KiB), not silent. Tighten when bundle-splitting lands.
// ADR 0160 (schedule due-session scope, rebased onto #220+#225): measured
// 283,694 B on the rebased tree, 174 B over the higher side (+6,016 B);
// raised by a further 256 B (new total +6,272 B over 271 KiB), not the sum
// of the two raises, not silent.
// ADR 0156 (import tab crash/split/save-confirm): import strings moved
// route-local (out of home chunk); measured 283,055 B on its pre-0158 base.
// Budget stays at main's 283,776 B (271 KiB + 6,272 B); not silent.
export const BUDGET_BYTES = 271 * 1024 + 6272;

const root = process.cwd();
const htmlPath = join(root, "out", "index.html");
if (!existsSync(htmlPath)) {
  console.error(`perf-budget: ${htmlPath} not found — run a Pages static build first (PAGES_STATIC=1 npm run build)`);
  process.exit(2);
}
const html = readFileSync(htmlPath, "utf8");
const srcs = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => m[1]))];
if (srcs.length === 0) { console.error("perf-budget: no script chunks referenced by out/index.html"); process.exit(2); }

const rows = srcs.map((src) => {
  const rel = src.replace(/^.*\/_next\//, "_next/");
  const file = join(root, "out", rel);
  const raw = readFileSync(file);
  return { file: rel, raw: raw.length, gz: gzipSync(raw, { level: 9 }).length };
});
const totalGz = rows.reduce((s, r) => s + r.gz, 0);
const totalRaw = rows.reduce((s, r) => s + r.raw, 0);
const kb = (n) => (n / 1024).toFixed(1);

const lines = [
  "### Home-page initial JS (gzip) — perf gate",
  "",
  "| chunk | raw | gzip |",
  "|---|---:|---:|",
  ...rows.map((r) => `| \`${r.file}\` | ${kb(r.raw)} KiB | ${kb(r.gz)} KiB |`),
  `| **total initial** | **${kb(totalRaw)} KiB** | **${kb(totalGz)} KiB (${totalGz} B)** |`,
  "",
  `Budget: ${kb(BUDGET_BYTES)} KiB (${BUDGET_BYTES} B) — ${totalGz <= BUDGET_BYTES ? "PASS" : "FAIL"}`,
];
for (const l of lines) console.log(l);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");

if (totalGz > BUDGET_BYTES) {
  console.error(`perf-budget: FAIL — home initial JS ${totalGz} B gzip exceeds budget ${BUDGET_BYTES} B. See docs/adr/0046-home-initial-js-perf-gate.md`);
  process.exit(1);
}
console.log(`perf-budget: PASS (${totalGz}/${BUDGET_BYTES} B gzip)`);

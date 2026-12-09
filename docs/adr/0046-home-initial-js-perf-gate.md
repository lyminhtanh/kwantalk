# ADR 0046 — Perf gate: home-page initial JS budget in CI

Status: accepted (2026-12-09, PR on feat/perf-gate)

## Context

Items #4/#5 of the PO R&D review (`e603cf5a990b1c02` result, mục 4–5): the
guide flows are already lazy (`await import()` in `guide-chat.tsx`), but
`providers.tsx`/`app-chrome.tsx` enter every route via `layout.tsx`, and CI
had no bundle-size gate — a regression would only be noticed by hand.
Aspiration from the review: home initial chunk ≤ 250 KB gzip, fail CI above it.

## Measurement (before setting the budget)

Cheapest build available in CI: the Pages static export
(`PAGES_STATIC=1 PAGES_BASE_PATH=/kwantalk npm run build` → `out/`).
Home-page initial JS = every `<script src>` chunk referenced by
`out/index.html`, deduplicated, gzipped at level 9:

- Measured on main `9da75a2`: **257,585 B gzip (251.5 KiB)**, raw ≈ 806 KiB
  across 13 chunks. Largest gzip chunks: 70.2 KiB, 46.4 KiB, 38.5 KiB, 32.7 KiB.
- 257,585 B already exceeds 250 KiB (256,000 B) by 1,585 B. Setting the gate at
  250 KiB would redden main CI on arrival without any code change — a virtual
  budget, not a gate.

## Decision

- Budget = **270 KiB (276,480 B) gzip** for home initial JS: current measured
  size + ~7.3% headroom. This catches a material regression (a new heavy eager
  dependency) without failing on build noise.
- `scripts/perf-budget.mjs` measures from `out/index.html`, prints a size
  table to the log and to `$GITHUB_STEP_SUMMARY` (visible on the PR), and
  exits non-zero above budget.
- CI: a step in the `test` job of `.github/workflows/kwantalk.yml`, right
  after `test:worker` and before Playwright — `PAGES_STATIC=1` build, then
  `node scripts/perf-budget.mjs`. Runs on PRs and pushes to main, unlike the
  Pages deploy job (push-to-main only).
- No bundle splitting in this change (out of scope); the 250 KiB aspiration
  stays as the target for that follow-up.

## Consequences

- Tighten the budget in the same PR that shrinks the initial bundle; never
  raise it silently to make CI pass — a raise needs its own justification here.
- The gate only covers eagerly-loaded `<script>` chunks on `/`; lazy chunks
  (guide flows) are intentionally excluded.
- Cost: one extra static build (~15 s locally) in the test job.

## Verification

`node scripts/perf-budget.mjs` run against a local Pages build prints the
table and PASS/FAIL line; exit code verified both under and over budget.

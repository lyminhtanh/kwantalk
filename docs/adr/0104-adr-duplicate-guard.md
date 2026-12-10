# ADR 0104: Block new duplicate ADR numbers in CI, without renaming merged ADRs

Status: accepted (2026-12-10)

## Problem

`docs/adr/` already contains duplicate `NNNN-` prefixes (51 numbers shared by
189 files as of this ADR) — parallel sessions each picked the same "next"
number. A duplicate number makes "ADR 0047" ambiguous and review findings
that cite ADR numbers cannot be resolved to one file.

## Decision

- Do not rename already-merged ADR files: code, PRs and other ADRs cite them
  by number and filename, so renaming would break those references for a
  cosmetic gain.
- Freeze the pre-existing duplicates as an exact-filename baseline in
  `scripts/adr-duplicate-check.mjs` (`BASELINE_DUPLICATE_FILES`). The check
  fails only on *new* duplicates: two or more files sharing a number that is
  not in the baseline, or any extra file added under a baselined number.
- Enforce it in the existing unit-test job: `src/lib/adr-duplicate.test.mjs`
  runs under `npm run test:unit` (the `test` job in
  `.github/workflows/kwantalk.yml`), so no new CI job is needed. The script
  also runs standalone (`node scripts/adr-duplicate-check.mjs`).
- New ADRs take the next unused number. This ADR is 0104, the first number
  after the then-maximum 0103.

## Consequences

- Pre-existing duplicates stay citable only by full filename; new work is
  unambiguous. A baselined duplicate may shrink over time (deleting a file is
  not flagged), but the baseline is never extended — fixing a duplicate means
  removing files, not adding one to the list.

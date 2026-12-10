# ADR 0078 — Version line opens recent-changes popup fed by build-time git log

- Status: Accepted (extends ADR 0077 settings version footer)
- Date: 2026-12-10

## Context

Settings ends with the version line (ADR 0077, PR #110). Tapping it expanded
inline diagnostics. Users want tapping the version line to show the ~20 most
recent changes, summarised, without a hand-maintained changelog. PR #113
attempted this on a stale base (PR #112, closed superseded by #110); its
approach (build-time `git log` baking + pure parser) is re-ported here onto
ADR 0077's footer, not cherry-picked.

## Decision

1. **Build-time generation.** `next.config.ts`, next to the ADR 0077 build
   metadata, runs `git log -60 --no-merges --pretty=format:%h%x1f%ad%x1f%s
   --date=short` (only when `.git` exists) and bakes
   `NEXT_PUBLIC_RECENT_CHANGES` JSON `[{sha, date, title}]`, merges dropped,
   conventional prefixes / PR numbers cleaned, capped at 20 by
   `src/lib/recent-changes.ts` (unit-tested). A preset
   `NEXT_PUBLIC_RECENT_CHANGES` env (e2e fixtures) wins and is re-validated/
   capped; shallow checkouts or no `.git` fall back to `[]`.
2. **CI history.** The `pages` and `deploy` jobs in
   `.github/workflows/kwantalk.yml` use `fetch-depth: 0` so the build sees
   ≥20 commits; the `test` job keeps the default shallow checkout.
3. **Popup UI, diagnostics consolidated.** Tapping the version line opens a
   modal using the shared dialog pattern (`useDialogFocus`: focus trap,
   Escape closes, focus returns to the version button, `aria-modal`),
   titled "Thay đổi gần đây / Recent changes", with current version line,
   a scrollable ≤20-item list (short date + cleaned title, text stays
   selectable/copyable), and an empty state "Chưa có dữ liệu thay đổi / No
   change data yet" (i18n vi+en). **Choice:** the previous inline
   diagnostics (build time / commit / mode / reload) move inside the popup
   as a compact block — one tap target, no inline expansion competing with
   the popup — instead of keeping both surfaces.

## Consequences

- Popup reflects commits as of build time; no runtime fetch, static Pages
  export unchanged. Commit subjects are shown cleaned — developer-oriented
  summary by design, not curated release notes.

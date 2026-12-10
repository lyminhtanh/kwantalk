# ADR 0077 — Recent changes popup generated from git log at build time

- Status: Accepted (depends on ADR 0076 / PR #112, the settings version line)
- Date: 2026-12-10

## Context

Settings ends with a version line (ADR 0076). Tapping it should show what
changed recently, without a hand-maintained changelog.

## Decision

1. **Build-time generation.** `next.config.ts`, next to the existing
   `NEXT_PUBLIC_GIT_SHA` / `NEXT_PUBLIC_BUILD_TIME` env stamping, runs
   `git log -60 --no-merges --pretty=format:%h%x1f%ad%x1f%s --date=short`
   (only when a `.git` directory exists) and bakes the parsed result into the
   client bundle as `NEXT_PUBLIC_RECENT_CHANGES`: JSON `[{sha, date, title}]`,
   merges dropped, conventional prefixes and PR numbers cleaned, max 20
   entries. A preset `NEXT_PUBLIC_RECENT_CHANGES` env value (tests/fixtures)
   takes precedence and is re-validated/capped. Shallow dev checkouts without
   enough history fall back to an empty list. Parsing lives in
   `src/lib/recent-changes.ts` with unit tests.
2. **Full-history CI checkouts for the build jobs.** The `pages` and `deploy`
   jobs in `.github/workflows/kwantalk.yml` use `fetch-depth: 0` so the build
   sees at least 20 commits. The `test` job keeps the default shallow checkout.
3. **Popup UI.** The version line becomes a subtle button (same text, meta
   token colour/size, faint underline and a small `›`). It opens a modal using
   the app's shared dialog pattern (`useDialogFocus`: focus trap, Escape to
   close, focus returned to the version button, `aria-modal`), titled
   "Thay đổi gần đây / Recent changes" with the current version line, a
   scrollable list of date + cleaned title, and an empty state
   ("Chưa có dữ liệu thay đổi / No change data yet"). List text stays
   selectable/copyable.

## Consequences

- The popup reflects commits as of build time; no runtime fetch is needed and
  the static Pages export works unchanged.
- Commit subjects are shown (cleaned), so this is a developer-oriented summary
  by design, not curated release notes.

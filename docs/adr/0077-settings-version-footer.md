# 0077 — Settings version footer: build metadata via next.config env, search-match exception

Context: PO decision (settings version indicator). Repo is Next.js 16, not Vite.

## Decision

1. **Position/form:** centred single muted line at the very end of Settings, after the second `limits-note`, still inside `settingsRef`, above the bottom nav via `.shell` padding. Not a `.setting-row` — no frame/border/badge. Text uses `--muted` + `--kt-font-meta` via `.app-version-footer` in globals.css (no hardcoded values). Wraps naturally on narrow screens.
2. **Search match:** ADR 0070 filter only matches `.setting-row` and hides `.limits-note` on any query, which would swallow a plain footer. Footer gets its own handling in the filter effect (like `.limits-note`): visible when the query is empty or when the footer matches, counts toward `anyVisible` so `settings-no-match` never shows contradictorily. Matching uses the visible text plus a `visually-hidden` span `Phiên bản · version · about · giới thiệu`, so typing "phiên bản", "version" or "about" surfaces it. The `.setting-row` definition is not widened.
3. **Version source (ADR 0046):** tag `v*` (from `GITHUB_REF_NAME`, `v` stripped) wins over `package.json.version`, else `"dev"`. Commit mirrors `scripts/build-pwa.mjs` `buildVersion()` (GITHUB_SHA → git short HEAD → `"dev"`); build time is `new Date().toISOString()` at config load. All three injected via `env:` in `next.config.ts` as `NEXT_PUBLIC_APP_VERSION` / `NEXT_PUBLIC_BUILD_COMMIT` / `NEXT_PUBLIC_BUILD_TIME` (same pattern as `NEXT_PUBLIC_APP_BASE_PATH`, ADR 0043) and read in one module `src/lib/build-info.ts`.
4. **Date display:** stored as ISO UTC at build, displayed as `Asia/Ho_Chi_Minh` via `Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })` at runtime. Main line shows only `dd/mm/yyyy`: `KwanTalk · v1.0.0 (abc1234) · 10/12/2026`; the `(commit)` part is omitted when no commit (dev). The `v` prefix is added at display only.
5. **Tap-to-diagnose:** the whole line is a transparent `<button type="button">` (no `user-select: none`, text stays selectable/copyable). Tapping expands a minimal diagnostics block: full build time with timezone, full 12-char commit, `NODE_ENV` mode, and a "Reload page" button (`location.reload()`). No modal, no animation, open state not persisted (closed by default on each visit). The repo has **no** service-worker update-check infra, so no "check for updates" is promised.
6. About page keeps reading `package.json` (unchanged).

## Out of scope

SW update checks/notifications, version display elsewhere, package.json bumps, tags, release-process changes (ADR 0046).

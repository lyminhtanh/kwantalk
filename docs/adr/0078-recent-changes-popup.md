# 0078 — Recent changes popup: build-time git log list replaces inline diagnostics

Context: PO decision for the Settings version line (ADR 0077). `origin/main` subjects are mostly conventional `feat/fix/perf(scope): …` with `(#NNN)` and ADR suffixes; merge commits also exist.

## Decision

1. **Source:** generated at build time from `git log` (`--no-merges`), scanning up to 60 commits for up to 20 eligible entries. No hand-written changelog — it drifts from real history.
2. **Filter:** only `feat`/`fix`/`perf` subjects; `chore`/`test`/`wip`/`tmp`/`fixup`/empty and CI/docs-only commits are dropped. Fewer than 20 is acceptable rather than padding with noise. Subjects mentioning credentials are dropped.
3. **Summary:** one line from the subject after stripping the conventional prefix, trailing `(#NNN)`, and `(ADR …)` references; truncated to ~100 chars at a word boundary. No AI at build or runtime (slow, irreproducible, can fabricate).
4. **Inject:** `next.config.ts` runs `git log` via `execFileSync` through the fixed parser in `scripts/recent-changes.mjs` and injects `NEXT_PUBLIC_RECENT_CHANGES` (JSON, ~2–3 KB). No extra network request. Commit dates stored as ISO from git, displayed `vi-VN` / `Asia/Ho_Chi_Minh`, newest first.
5. **Popup:** tapping the version line opens a dialog (i18n title “Thay đổi gần đây” / “Recent changes”) instead of expanding inline diagnostics. Own scroll region, close button, `Esc`, and backdrop click all close; text is selectable/copyable; focus moves to the close button on open and returns to the version line on close (existing `useDialogFocus`). Open state is not persisted.
6. **Diagnostics move:** full commit, full build time, mode and “Reload page” move to the bottom of the popup below a separator (ADR 0077 content, new location).
7. **Fallback:** if git is missing, the checkout is shallow, or no commit qualifies, the build still succeeds and the popup shows “Chưa có dữ liệu thay đổi gần đây.” — no raw JSON, no fake commits. CI build jobs therefore use `fetch-depth: 0`.
8. **Search:** the version-line search exception from ADR 0077 is unchanged (visible on empty query or match).

## Out of scope

Hand-written changelog, AI summaries, commit bodies/diffs/PR links, service-worker update checks, turning the version line into a settings row.

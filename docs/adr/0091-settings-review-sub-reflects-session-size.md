# 0091 — Settings review hint reflects the chosen session size

Context: ADR 0090 let the learner choose 5/10/20 sentences per review session, but `settings.reviewSub` in `src/lib/i18n.ts` still hardcoded "Ôn tối đa 10 câu…" / "Review up to 10 sentences…" in both vi and en. A non-tech PO round found this contradiction in Settings ("ghi tối đa 10 câu nhưng tôi chọn 20 được") — a new user no longer knows which number the device obeys.

Decision: `settings.reviewSub` takes `{n}` in vi and en, rendered via `tx(uiLang, "settings.reviewSub", { n: sessionSize })` at the Settings review row (`src/app/settings/page.tsx`), reading the same `sessionSize` prefs state already held by the adjacent size selector (default 10 when unset, per ADR 0090). Changing the size updates the hint immediately. The same contradiction in the in-app guide (`docs/guide/review.md`, rebuilt into `src/lib/guide/pages.json`) and the README feature table now states the size is the chosen 5/10/20 (default 10) instead of a fixed 10. Unrelated "10" mentions (AI-check quota estimate, review intervals) are untouched.

Consequences: none for behaviour — only the descriptive text tracks the existing preference. Learners on the default see the same words as before.

Verified by the existing Playwright session-size test extended to assert the hint reads "Ôn tối đa 5 câu" after choosing 5 in Settings, plus lint, typecheck, unit, worker and perf budget.

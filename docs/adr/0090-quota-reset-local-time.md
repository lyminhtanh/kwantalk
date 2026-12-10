# 0090 — Quota notices name next local midnight, not 00:00 UTC

Context: A non-tech PO (elderly phone user) hit a quota notice while downloading a lesson: "Hết hạn mức… tiếp tục sau 00:00 UTC". UTC means nothing to a Vietnamese learner — she could not tell whether she must wait minutes or hours, and feared a long wait. The same hardcoded "00:00 UTC" wording sat in four user-visible places: `card.prefetchQuota` and `import.refineQuota` (vi + en in `src/lib/i18n.ts`), the `quota` entry of `REVIEW_MESSAGES` in `src/lib/ai-review.ts`, and the daily-write-cap error thrown in `src/lib/sync.ts`.

## Decision

1. **One local formatter**: `formatQuotaReset(lang, now?)` in `src/lib/i18n.ts` returns the next local midnight (00:00 on the learner's device, `new Date(y, m, d + 1)`) formatted with `Intl.DateTimeFormat` in the UI language (`vi-VN` / `en-US`), e.g. vi "11/12, 00:00". Shown text becomes "…tiếp tục sau {reset}." / "…continue after {reset}.".
2. **Placeholder on existing keys**: `card.prefetchQuota`, `import.refineQuota` (vi + en) gain a `{reset}` parameter, passed at every call site (library prefetch notice, AI refine fallback note). No threshold or counting changes anywhere.
3. **AI review quota goes through i18n**: the hardcoded `quota` string is removed from `REVIEW_MESSAGES` (type now excludes `quota`); the import page's polish handler renders quota via the existing `import.refineQuota` key with `{reset}` — same wording, localized like the other review messages' sibling keys.
4. **Sync quota is a typed error**: `sync.ts` now throws `SyncQuotaError` (internal message, no user text, no UTC). The sync catch in `src/app/providers.tsx` maps it to a new key `notice.syncQuota` (vi + en, `{reset}`) for both the sync status and the notice, replacing the generic `notice.syncFail` only for this case. The daily write cap (`MAX_DAILY_WRITES`, UTC-day counter) is unchanged.
5. **Perf budget**: the helper is a few lines of `Intl` calls on rare notice paths; the budget was not raised (see Verification).

## Verification

- `src/lib/i18n.test.mjs`: new test pins next-local-midnight formatting for both languages from a fixed local `now`, and asserts `{reset}` + no `UTC` in all three quota keys (vi + en).
- lint / typecheck / unit / worker tests pass; `npm run perf:budget` after the build gates the home initial JS budget (unchanged).

## Out of scope

Changing quota thresholds or day boundaries (the sync write counter still resets on its existing UTC day), a countdown timer, or localizing the remaining hardcoded Vietnamese strings in `REVIEW_MESSAGES`.

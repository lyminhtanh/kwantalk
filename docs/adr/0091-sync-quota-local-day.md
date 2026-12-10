# 0091 — Sync write-quota day is the device-local day, matching its notice

Context: PR #139 (ADR 0090) changed the sync-quota notice to name next **local** midnight (`formatQuotaReset` in `src/lib/i18n.ts`), but the counter behind it (`MAX_DAILY_WRITES` / `writesToday` in `src/lib/sync.ts`, meta field `writeDay`) still keyed on the UTC day (`utcDay`: `toISOString().slice(0, 10)`). In Vietnam (UTC+7) a learner told "hết hạn mức đến nửa đêm" (quota used up until midnight) stayed blocked past local midnight until 07:00 local — the notice and the counter disagreed, so the app looked broken.

## Decision

1. **One local day key for the sync counter**: `sync.ts` drops `utcDay` and keys `writeDay` on the existing `localDayKey(now)` from `src/lib/sync-core.ts` (local `getFullYear/getMonth/getDate`, already used by `isEodDue`) — the same device-local 00:00 boundary `formatQuotaReset` (ADR 0090) formats. Notice and counter now reset at the same instant. `MAX_DAILY_WRITES` (900) is unchanged.
2. **One-time counter reset on upgrade**: a stored UTC `writeDay` string will not equal the new local key, so `writesToday` resets to 0 on the first sync after this ships. Harmless: the cap is a client-side abuse guard, not accounting.
3. **Server quotas stay UTC, by necessity**: the other quota notices using `formatQuotaReset` (`card.prefetchQuota` for cloud-voice prefetch, `import.refineQuota` for AI refine/review in `src/lib/ai-review.ts` / `src/lib/refine.ts`) are triggered by provider 429s — Cloudflare Workers AI's daily free allocation (error 4006 in `cloud-voice/worker/index.js`) resets on the provider's UTC day, and the client cannot move that boundary. Those remain provider-bound; only the client-owned sync counter can (and now does) follow local midnight. The directory worker's per-day rate buckets (`dayOf` in `directory/worker/index.js`) are likewise server-side UTC and untouched.

## Verification

- `src/lib/sync.test.mjs`: new ADR 0091 test pins `localDayKey` flipping between 23:59:59 and 00:00:00 local (built from local date components, so it holds in any host timezone).
- lint / typecheck / unit / worker tests pass; perf budget unchanged (a function swap, no new code on hot paths).

## Out of scope

Changing `MAX_DAILY_WRITES`, the provider quota wording (its reset instant is not the client's to promise), or any server-side day bucket.

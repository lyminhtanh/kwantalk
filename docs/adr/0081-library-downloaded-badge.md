# ADR 0081: Library cards show a “Đã tải / Downloaded” badge for offline-ready lessons

## Status

Accepted.

## Context

Prefetching a lesson's cloud voice (per-sentence clips in the on-device voice cache, ADR 0004/0010) was only reachable—and only visible—inside the card's “⋯” menu (`card.prefetch`). A learner returning to the Library could not tell at a glance which lessons play offline, unlike YouTube/Spotify download badges. There is a learned pattern in this app to keep things simple and explicit (PO grill, cross-platform session 16, point 2).

## Decision

1. A library lesson card shows a small, plain-text badge — icon (`download`, shared icon set ADR 0073) + i18n label `card.downloadedBadge` (“Đã tải” / “Downloaded”) — in the card meta line when the lesson is fully stored offline.
2. “Fully stored” uses the existing prefetch source of truth, the voice clip cache (`src/lib/voice-cache.ts`): every non-empty, whitespace-normalised, de-duplicated practice sentence has a stored clip (any speaker — playback already falls back across cloud speakers, ADR 0010). An empty lesson never shows the badge.
3. The Library page reads the clip list once (`listClips`) and recomputes after a prefetch finishes, so the badge appears without a reload even for a partially-failed prefetch if the remaining sentences were already stored.
4. Scope: badge only. The prefetch menu item/flow is unchanged, and no “Downloaded” filter is added in this change.

## Consequences

- Learners can spot offline-ready lessons on the card itself, as in YouTube/Spotify.
- The check is read-only over the existing cache; it adds no new storage, keys, or quota behaviour.
- Editing a sentence's practice text changes its clip key, so the badge correctly disappears until that sentence is prefetched again; eviction from the capped cache (LRU) can also remove it, which matches actual offline readiness.

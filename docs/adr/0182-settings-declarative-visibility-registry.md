# 0182 — Settings visibility is declarative: a pure registry decides what renders, search is data not DOM scrape

Supersedes only the *implementation* notes of ADR 0070 (settings-search) and ADR 0071 (settings-search-reset): their requirements are preserved verbatim (diacritic-folded matching such as "toi" → "Tối", empty groups and their tier heads hidden, clearing the query restores the full predicate set, the no-match block with the ≥48px "Hiện lại tất cả" reset button, the version footer counting toward anyVisible per ADR 0077). What changes is the mechanism: visibility was previously computed by an effect that scraped the rendered DOM (`style.display` per row/card/head) and re-ran on every mutation via a `MutationObserver`. That scrape is deleted.

## Decision

- One pure registry (`src/lib/settings/visibility.ts`): each Settings block declares `id`, `tier`, an ADR 0037 visibility predicate over stored prefs, and its searchable i18n keys. `visibleBlocks(prefs, query, labels)` and `visibleTiers(prefs, query, labels)` are pure functions of prefs + query + rendered labels; the page renders exactly what they return. Tier heads render iff ≥1 block in the tier is visible (ADR 0037), now computed in React instead of by sibling-DOM toggling.
- The Cloudflare card (and QR row, which already followed this rule) renders **only when a valid Worker is configured** (`normalizeWorkerUrl(url) !== "" && key !== ""`, the `enabled` flag excluded), per ADR 0037 — owner decision 2026-12-16. This reverses the later always-visible not-connected form (ADR 0170): a fresh profile no longer sees the Advanced tier at all. The component still mounts and its `#cloud=` fragment effect still runs while hidden, so a first link from another device still lands (ADR 0037), exactly as the Feed `#feed=` consumer does.
- Hidden is still not deleted: evaluating visibility never writes storage. Blocks whose state lives inside the component (feed sources, first-sync snapshot, intermediary host) report that fact up so the registry predicate can use it; their own effects keep running regardless of visibility.
- Search semantics preserved: empty query → predicate only; non-empty → predicate AND normalized query contained in the block's rendered labels (plus literal keywords, e.g. the version footer's hidden "Phiên bản · version · about" line). Matching `details.settings-more` sections open. No-match iff query non-empty and the visible set is empty.
- Frequent shortcuts and scroll-position restore (ADR 0174 / #290) are untouched page chrome outside the registry.

## Verification

Unit table tests (`src/lib/settings/visibility.test.mjs`) encode the ADR 0037/0070/0071/0077 cases with literal expected values; e2e `settings-gating` / `settings-responsive` expectations were ported to the registry semantics (fresh/invalid profiles: no Cloudflare card; search/no-match/footer cases unchanged in outcome).

# ADR 0085: Library “Đã tải / Downloaded” filter pill

## Status

Accepted.

## Context

The Thư viện card already shows a “Đã tải” badge when every sentence is stored offline (ADR 0081, PR #123), but there was no way to list only those lessons — unlike YouTube/Spotify “Downloads”, a learner with a large library had to scroll hunting for badges (cross-platform PO, điểm 3). The extra-filter pill row (`Đã hoàn thành` / `Có câu khó`) and library prefs (ADR 0083, PR #125) already provide the exact mechanism this needs.

## Decision

1. Add a third toggle pill in the existing extra-filters row, between Completed and Has-difficult: `library.filterDownloaded` (“Đã tải” / “Downloaded”), with a facet count `library.filterDownloadedCount` (“{count} bài” / “{count} lessons”) in `data-testid="count-downloaded"`, following the ADR 0054/0065 pill-count rule (counts lessons passing every OTHER active filter).
2. “Downloaded” means exactly the badge condition (ADR 0081): the lesson id is in `downloadedIds`, computed with `allTextsStored` over the on-device voice clip cache. No new condition — the badge and the filter can never disagree. The badge and the prefetch/download menu flow are unchanged.
3. The choice persists in the existing `kwankii.library.v1` prefs as `downloadedOnly` (default `false`), restored on visit and reset by `clearFilters()`, like `completedOnly`/`difficultOnly` (ADR 0083). The Câu khó section respects it the same way it respects `completedOnly`.

## Consequences

- One tap shows only offline-ready lessons, matching the YouTube/Spotify Downloads mental model; the pill count tells how many before toggling.
- Because the filter reuses the badge's `downloadedIds` set (recomputed when the clip cache changes), editing a sentence or cache eviction drops the lesson from the filtered list just as it drops the badge.
- Facet counts for the neighbouring pills (source, vault, completed, difficult) now also honour `downloadedOnly`, keeping every pill's “how many if I switch this on?” answer consistent.

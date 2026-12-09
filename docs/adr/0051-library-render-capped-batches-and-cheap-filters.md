# Library renders capped batches; completed/difficult are cheap pills

The Library rendered every filtered lesson and every difficult sentence at once, so a 50+ lesson store built hundreds of card DOM nodes on load. Search/sort/filter still run over the full store (real data, no subset), but only the first 30 matching lessons and 30 difficult sentences are mounted; a ≥48px (token `--kt-touch-primary`) "Xem thêm" button reveals the next batch of 30. Changing query/filters/sort resets the batch via a filter-keyed limit, so a widened list never leaks into a new filter.

Two cheap toggle pills join the existing filter row: "Đã hoàn thành" (`lesson.completed`) and "Có câu khó" (any `pair.difficult`), applied to the same filtered list; the difficult section respects the completed pill and vault/source filters. No card/menu markup changes.

Search no longer re-normalizes every lesson's text per keystroke: haystacks are precomputed once per store change (`useMemo` on `store.lessons`), the query is debounced 180ms, and the update is wrapped in `startTransition` so typing stays responsive.

Consequence: DOM node count for a large library at first paint is bounded by 30 cards + 30 difficult rows regardless of store size; the full matching count stays visible in the subtitle. Playwright `my-lessons` asserts the cap, the batch reveal, both pills, and the ≥48px button against a 65-lesson fixture.

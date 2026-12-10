# 0086 — Thư viện says when a remembered filter is hiding lessons

Context: ADR 0083 made Thư viện remember its filters across visits. A virtual-user PO (65, phone, slow tap) flagged the flip side: reopening the library days later with yesterday's "Đang học dở" filter still applied, lessons were simply absent with no explanation — "tôi sẽ tưởng bài bị mất" (I would think the lessons were lost). The empty-state "Xóa bộ lọc" button only appears when zero lessons match, so a filter that hides *some* lessons (the common case) is silent.

## Decision

1. **Notice line:** whenever any narrowing filter differs from its default, a small line sits directly above the lesson list: "Đang chỉ hiện bài theo bộ lọc đã chọn — bấm Xem tất cả để thấy hết." (`library.filterNotice`, vi + en via i18n, styled with design tokens only — `--chip`/`--ink`, no hardcoded colors). It is visible regardless of whether some lessons still match.
2. **Which filters count:** live page state — search text, source pill, vault (only while vaults are on and a specific pair is chosen), completed-only, downloaded-only (ADR 0085), has-difficult. Sort order never counts: it hides nothing. The downloaded-only filter arrived in parallel (ADR 0085, PR #129) and is part of the same predicate.
3. **"Xem tất cả" button:** one tap resets every filter (and sort) to defaults via the existing `clearFilters()`, which now also drops the remembered prefs key itself (`clearLibraryPrefs()` removes `kwankii.library.v1` and dispatches the prefs event) — so the next visit opens unfiltered too, not just this one.
4. **Unfiltered visits stay clean:** with all defaults, nothing extra renders — first-visit experience is unchanged.

## Out of scope

Naming the active filters in the line (e.g. "đang lọc: Đang học dở"); a settings toggle to disable filter memory (ADR 0083 behaviour stays); persisting sort reset separately from the other filters.

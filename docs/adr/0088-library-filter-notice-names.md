# 0088 — Thư viện names the filters that are hiding lessons

Context: ADR 0086 (PR #130) added a notice when a remembered filter hides lessons, but the line was generic: "Đang chỉ hiện bài theo bộ lọc đã chọn — bấm Xem tất cả để thấy hết." A virtual-user PO (65, phone, slow tap; point 4 of its report) verified the notice exists yet still could not tell WHICH of the three look-alike pills — Đã tải / Đã hoàn thành / Có câu khó, all ending "… bài" — was hiding the rest.

## Decision

1. **Named notice:** the line now reads "Đang chỉ hiện: {names} — bấm Xem tất cả để thấy hết." (vi) / "Showing only: {names} — tap Show all to see everything." (en), key `library.filterNoticeNamed` via the existing `tx` templating. The generic `library.filterNotice` remains as the fallback if no name can be built (unreachable in practice, kept for safety).
2. **Names come from the existing pill labels**, lowercased in the UI language, so the notice names the very buttons on screen: search text (`library.filterSearchName` — "tìm “{query}”" / "search “{query}”"), the selected vault pair label, source pill (`library.filterRecording` / `library.filterInProgress`), and the completed / downloaded / difficult toggles (`library.filterCompleted` / `library.filterDownloaded` / `library.filterHasDifficult`). No new visual values; names are joined with ", " when several filters are on.
3. **Everything else from ADR 0086 stays:** shown only while a narrowing filter differs from default, sort alone never triggers it, and the "Xem tất cả" button still resets every filter (and the remembered prefs key) via `clearFilters()`.

## Out of scope

Renaming the three look-alike pills themselves; listing per-filter match counts in the notice; changing which filters persist (ADR 0083) or count as narrowing (ADR 0086).

# 0068 — Review screen before save: keep-tick per sentence, hide translations, counted CTA

Status: accepted (2026-12-10)

Context: After recording stops, `acceptRecording` already lands the learner on the
existing Kiểm tra bản dịch screen (quick edit, per-sentence listen, merge, delete,
save with a sticky bar) — the PO review (origin/main e7f11a3, decision §3) ruled
"làm bổ sung tối thiểu, bác làm lại từ đầu". Three gaps remained: no bulk
keep/drop per sentence (only one-by-one delete), no way to hide the translation
column while reviewing the source text, and the save CTA named no sentence count
(the count lived in separate save-bar text).

Decision:

- Each preview row gets a "Giữ" keep checkbox, ticked by default, ≥48px touch
  target on design tokens (`--kt-touch-min`), no hard-coded colours. Untick =
  exclude from the saved lesson only.
- Exclusion is applied in `saveLesson()` immediately before persisting
  (`previewPairs.filter(...)` into `keptPairs`), never by mutating/re-indexing
  `previewPairs`. Kept pairs therefore retain the exact `clip` timing attached
  by index at preview build (`buildPreview`), including recording lessons.
  Excluded state resets on every new preview build, on clear, and after save.
- A screen-level toggle (Ẩn/Hiện bản dịch, `aria-pressed`) hides/shows the
  translation input in the review list only; stored pair data is unchanged.
- The save CTA reads `Lưu thành bài học (N câu)` / `Save as lesson (N sentences)`
  with N = kept count, computed from the tick state (never hard-coded); the
  save-bar text and the valid-count subline also report the kept count, and
  save is disabled when zero sentences remain ticked.
- Unchanged: quick edit per sentence, per-sentence listen, merge, delete,
  clip-by-index mechanism, recording acceptance flow, text-paste path.

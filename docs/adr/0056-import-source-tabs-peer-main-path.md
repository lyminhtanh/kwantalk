# ADR 0056 — Import source tabs are peer choices on the main path; technical tools stay behind “Tuỳ chọn nâng cao”

Status: accepted (2026-12-09)

## Context

PR38 grouped the recording/file sources behind the “Tuỳ chọn nâng cao” toggle so first-time learners see one simple paste path. Returning learners used to tab/mic/file import (YouTube/Spotify habits: record, upload and paste as equal choices) then had to open a technical-sounding toggle before the mic/file tabs were even visible — the first dead-end on Thêm bài.

## Decision

- The source tab row (Văn bản / Ghi âm / Tải tệp, `import-tabs` / `import-tab` design-token styles in `globals.css`) is **always rendered on the main path** as three peer choices, regardless of `advancedOpen`. Selecting Ghi âm or Tải tệp uses the existing `RecordingPanel` flows unchanged; accepting a recording still returns the draft to the Văn bản tab for preview/save.
- Everything technical stays **closed by default** behind “Tuỳ chọn nâng cao” exactly as PR38 left it: vault/ngăn bài picker, Worker/AI-refine controls (tách câu thông minh, trau chuốt, dịch thiếu bằng trình duyệt, khôi phục bản thô/gộp câu), feed section and clear-all danger zone. `advancedOpen` no longer gates the tabs.
- The Văn bản path keeps its prominent position: textarea + subtitle hint + primary “Nghe thử” button, and the save bar, are unchanged.

## Trade-off (explicit)

New learners now see three source choices instead of one, so the first screen is slightly busier (one extra row). That cost is accepted deliberately: hiding Ghi âm/File behind a “technical” toggle mislabels ordinary learner actions (recording/uploading) as advanced, and returning learners searching for them hit a dead end. The genuinely technical tools remain hidden, so the simplification PR38 aimed at is preserved where it matters. Revisit only if first-run friction shows up in PO walks.

## Consequences

- Playwright `import-refine` beginner-path test updated: tabs (incl. Ghi âm) visible by default at 390px while Tách câu thông minh/Xoá hết stay hidden until advanced opens; `my-lessons` `openMoreWays` helper no longer opens advanced first (with a comment citing this ADR).

## Acceptance (measured by tests)

- `e2e/import-refine.spec.ts` beginner-path test: all three source tabs visible with advanced closed; “Tách câu thông minh” and “Xoá hết” count 0 until the toggle opens; paste → Nghe thử → prominent save still works.
- `e2e/my-lessons.spec.ts` recording flows reach the Ghi âm tab without opening advanced.

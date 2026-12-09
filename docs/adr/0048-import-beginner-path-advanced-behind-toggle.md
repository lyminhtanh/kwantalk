# 0048 — Import page: beginner path first, advanced features behind one closed toggle

Status: accepted

## Context

A first-time, ~60-year-old user walkthrough (subagent report, section 6 and
confusion point 1) found `/import` the most overwhelming screen: tabs
"Ghi âm Tab / Mic" and "Tải âm thanh", Worker/app-key/Gemma notes, "Trau
chuốt", "Tách câu thông minh", "Lọc từ đệm" and a "Xóa hết" button next to a
hidden-at-the-bottom "Lưu bài học". The newcomer needs only: paste sentences
→ listen → save.

## Decision

- Default view shows only the beginner path: paste textarea, primary
  "Nghe thử" button (≥52px via `--kt-touch-primary` / BRAND_SIZE.touchPrimary),
  the editable preview of parsed sentences, and the sticky save bar whose
  "Lưu bài học" button is ≥52px and always visible once a preview exists.
- Everything else is behind one closed-by-default "Tuỳ chọn nâng cao"
  button (`advancedOpen`, `aria-expanded`/`aria-controls`): source tabs
  (record/file), vault picker, smart-split + filler toggle, Worker note,
  community FeedSection, and — inside the preview — translate-missing,
  restore-raw, polish (Trau chuốt) and merge-next. No feature is removed;
  opening the toggle restores all of them.
- "Xóa hết" moves into a danger zone at the bottom of the advanced panel,
  far from Lưu, and becomes two-step: first click asks "Xoá thật chứ?"
  with Giữ lại / Xóa hết.
- Plain-language renames where unambiguous: tab "Ghi âm Tab / Mic" →
  "Ghi âm bằng micro"; "Worker" → "Máy chủ giọng đọc của bạn"; filler
  toggle "Lọc từ đệm (um, uh, you know)" → "Bỏ từ đệm như “um, uh” khi
  tách câu"; Worker/secure-context notes rewritten without server/HTTPS
  jargon for the beginner-facing lines.
- Styling uses existing design tokens (`--kt-touch-primary`,
  `--kt-touch-min`, `--kt-font-body`, `--danger`) from BRAND_SIZE/BRAND_FONT
  via the generated token sheet; no hardcoded colours/sizes.

## Test expectations changed (and why)

- `e2e/import-refine.spec.ts`: smart-split/filler/clear flows now open
  "Tuỳ chọn nâng cao" first and the clear-all test asserts the new
  confirmation step (cancel keeps text, then confirm wipes). Added a
  390px beginner-path test: advanced controls absent by default, cancel,
  and the save button is ≥52px tall; opening advanced reveals old features.
- `e2e/my-lessons.spec.ts`: the record-tab test opens advanced options and
  uses the renamed "Ghi âm bằng micro" tab label.

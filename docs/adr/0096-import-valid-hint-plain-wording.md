# 0096 — Import count line says plainly that a missing Vietnamese meaning still saves

Context: PO S10 point 2 (`/import`, text tab): the preview count line read "{n} câu hợp lệ · sửa bản dịch trước khi lưu" / "{n} valid sentences · fix translations before saving". A newcomer who pasted English only feared the lesson could not be saved without Vietnamese meanings, did not know what "valid" meant, and the tip explaining "missing meaning still saves; write `English | Vietnamese` on one line" was collapsed behind the "Mẹo/Tips" details. Verified in code: `parseLines` accepts a line with no `|` and stores `vietnamese: ""` (`src/lib/lessons.ts:97,102`), and `saveLesson` blocks only on parse errors or zero kept pairs — never on an empty meaning (`src/app/import/page.tsx:476`). So the old wording implied a save requirement that does not exist.

## Decision

1. **Count line in plain words** (`import.validCount`, vi+en): "{count} câu đã nhận — thiếu nghĩa vẫn lưu được" / "{count} sentences received — missing meaning still saves". No logic change: splitting and saving are untouched.
2. **Pair-format hint NOT surfaced**: adding a permanent `English | Vietnamese` hint line under the textarea was tried and dropped — it pushed home initial JS past the ADR 0046 perf budget (277632 B gzip; main already sits at 277597 B). The format tip stays in the collapsed Tips block.
3. **Unchanged**: `parseLines` splitting rules, save validation, auto-translate, and the Tips details content.

## Verification

- `e2e/import-refine.spec.ts`: pastes one English-only line, previews, asserts the new count line text appears and no "hợp lệ" wording remains.
- lint / typecheck / unit / worker tests pass; perf budget re-checked after the wording change (see PR).

## Out of scope

The "Nghe thử" primary button label and below-the-fold save bar (S10 points 1 and 3), surfacing the pair-format hint permanently, and any change to line-splitting behaviour.

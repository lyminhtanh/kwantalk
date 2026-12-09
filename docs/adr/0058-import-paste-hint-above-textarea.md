# 0058 — Import paste hint sits directly above the text area on the main path

Status: accepted (2026-12-09)

Context: PR #60 added `import.subtitleHint` telling users a copied subtitle
block can be pasted into the import text area and the app strips cue numbers
and timestamps. A novice end-user walk (2026-12-09) still missed it: the hint
rendered *below* the textarea (`src/app/import/page.tsx`), so a first-time
user facing an empty box never read it before deciding not to paste. The
wording also led with the copying procedure instead of the plain answer.

Decision:

- The hint moves to immediately above the `#lesson-lines` textarea on the
  main ("text") tab — the only place it renders — carrying
  `data-testid="import-subtitle-hint"` so Playwright can pin its position.
- One merged line, not two: it opens with the plain-language answer
  ("Dán chữ ở đây được. Dán cả đoạn phụ đề chép sẵn cũng được, máy tự bỏ số
  thứ tự và giờ chạy." / EN equivalent), then keeps the copy-from-video
  steps in the same sentence block. The below-textarea duplicate is removed.
- No link is promised: the hint says paste text or a copied subtitle block
  only; it never claims a URL can be pasted.

Consequences: a new user sees, before the empty box, that pasting a whole
subtitle block is safe. Playwright asserts the hint precedes the textarea in
DOM order and is the only subtitle hint on the page.

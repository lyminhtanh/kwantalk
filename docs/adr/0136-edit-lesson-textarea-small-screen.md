# ADR 0136: Edit-lesson sentence fields grow on small screens

Status: accepted

## Context

In the library, editing a lesson's sentences on a 360-430px screen used
one-line `<input>` fields, so long EN/VI sentences were truncated and could
not be read to edit them. The five per-sentence tool buttons (listen/play,
move up/down, delete) sat in a right-hand column, squeezing the fields and
remaining hard to hit; the floating guide-assistant button could overlap a
sentence row's buttons, and the mini player covered the bottom of the list.

## Decision

- The EN and VI edit fields in the library (`my-lessons`) become
  auto-sizing `<textarea>`s (same scrollHeight pattern as the guide chat
  input): they grow with content, never truncate, and keep the exact same
  string values, so the stored lesson format is unchanged. The import
  page keeps its existing `<input>` fields.
- On screens up to 559px, the per-sentence tool row moves below the two
  text fields and every tool button becomes a `--kt-touch-primary` (52px)
  target with token-based gaps; desktop keeps the side column at
  `--kt-touch-min` (48px). All sizing goes through the existing tokens.
- While a lesson is being edited, the guide FAB is hidden (the existing
  `body:has(.lib-menu) .guide-fab` pattern), the editing list gets bottom
  padding, each sentence row gets token-based `scroll-margin-bottom`, and
  focusing a field scrolls it into view (`block: "nearest"`), so neither
  the FAB nor the mini player covers the row being edited.
- Save, delete, and move behaviour is unchanged.

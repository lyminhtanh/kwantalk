# ADR 0164: Library detail-state accessibility (audit C)

Date: 2026-12-13. Status: accepted.

Context: audit C (issues 1,2,4,5) — delete dialog lacked `role="dialog"`
semantics findable by AT queries (it was `alertdialog` with no role match for
`[role=dialog]` tooling), the ⋯ bottom sheet dominated small phones with
low-contrast muted rows, the auto-seeded "Bài mẫu" read as the user's own
lesson, and the zero-result search state offered two equivalent exits
("Xem tất cả" in the filter notice + "Xóa bộ lọc" in the empty card).

Decision:
- Delete confirm: `role="dialog" aria-modal="true" aria-labelledby` (title id)
  + `aria-describedby` (body id); focus moves to the safe cancel button on open
  (explicit effect on top of the shared `useDialogFocus` trap, which already
  focused the first focusable — the cancel).
- Card menu: rows drop to 44px min-height / 8px padding, regular-item text uses
  `--ink` (was `--muted`), sheet max-height capped at `min(72dvh, …)`; the
  danger group stays pinned outside the scroll body, separated and visible
  without scrolling. 44px (not the previous 48px+) trades a little tap area for
  the sheet fitting comfortably — still above WCAG 2.5.8 minimum.
- Sample lesson: presentation-only fix — a "Bài mẫu · dùng thử" badge plus a
  one-line guide on the library card. Sample seeding (`sampleSeeded` in
  providers, `SAMPLE_LESSON_ID`) is untouched, so first-run/tests are intact.
  Chosen over removing the seed / adding a real empty state when the sample is
  deleted: smaller, and the empty state (library.empty) already exists for the
  zero-lesson case.
- Search-empty: the filter notice (with its "Xem tất cả" button) renders only
  when there are results to show; at zero results the empty card's single
  "Xóa bộ lọc" is the sole exit.

Consequences: dialog is discoverable via `getByRole("dialog")`; menu fits
360px viewports with danger visible; sample is unmistakable without changing
seeding. E2E updated (menu row-height floor 44px; zero-result clearing via
"Xóa bộ lọc") and a new audit-C test covers role/focus, 360px fit, sample
marking, and the single exit.

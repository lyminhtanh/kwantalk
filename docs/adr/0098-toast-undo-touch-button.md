# 0098 — Toast undo is a visible touch button, not underlined inline text

Status: accepted (2026-12-10)

Context: PO walk S29 point 2 found the "Hoàn tác" (Undo) button in the
sentence-removal toast (`app-chrome.tsx`) was only underlined text inline in
the toast sentence: no padding, no visible button boundary, and a touch
height well under the system minimum. A user with a slow/uncertain tap easily
misses it and the sentence stays deleted (the toast auto-dismisses after 8s).

Decision:

- Render the toast undo as its own visible button (`.toast-undo` in
  `globals.css`): chip background with border/radius from design tokens,
  `min-height: var(--kt-touch-min)` (48px), label at the toast's existing
  readable font size inherited from `.toast`. The toast lays out message and
  button as a flex row so the button sits at the trailing edge.
- Unchanged: undo mechanism, auto-dismiss timing, toast wording, and the
  non-action toast (`.toast` without a button).

Consequences: the undo target is ≥48px tall and visually distinct.
Playwright `my-lessons.spec.ts` asserts the bounding-box height ≥48px before
clicking it and then verifies the sentence is restored.

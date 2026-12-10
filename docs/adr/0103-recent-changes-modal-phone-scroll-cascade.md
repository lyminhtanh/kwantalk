# ADR 0103: Recent-changes (and PWA) modal must scroll its middle list on phones

Status: accepted (2026-12-10)

## Problem

On a phone (GitHub Pages build) the "Thay đổi gần đây" popup could not be
scrolled: the middle of the list was visible, dragging did nothing, and only
the Đóng button showed at the bottom. ADR 0081 / PR124 had supposedly fixed
this with a flex-column modal, `max-height: min(80dvh, 640px)`, and an inner
list with `overflow-y:auto; touch-action:pan-y`.

## Root cause

CSS cascade. `.recent-changes-modal { display:flex; … }`
(src/app/globals.css:36) and `.modal { display:grid; … }`
(src/app/globals.css:552) have equal specificity (one class each), and the
`.modal` rule comes later in the file, so `display:grid` won. In a grid the
scroll pane (`.recent-changes-groups`, `flex:1 1 auto; min-height:0`) is an
auto-sized track: it grows to its full content height instead of shrinking,
`scrollHeight === clientHeight`, nothing is scrollable, and the
`overflow:hidden` on the modal clips the excess. The earlier e2e only
asserted scrolling *when* the list happened to overflow, so it passed while
the bug shipped.

## Decision

- Raise the recent-changes rule to `.modal.recent-changes-modal`
  (two-class specificity) so the flex-column layout reliably wins over
  `.modal`. Header, diag line and Đóng stay fixed (`flex:none`); the middle
  `.recent-changes-groups` pane (`flex:1 1 auto; min-height:0;
  overflow-y:auto; touch-action:pan-y; overscroll-behavior:contain`) is the
  only scroller.
- Harden the shared `.modal` (also used by the PWA-install popup): cap it at
  `max-height: calc(100dvh - safe-area-insets - 32px)` with
  `overflow-y:auto; touch-action:pan-y; overscroll-behavior:contain`, so any
  modal that scrolls as a whole still scrolls by touch on small screens.
  The recent-changes modal overrides this with `overflow:hidden` (inner pane
  scrolls instead) via its higher specificity.
- Tokens only; no new colours or hardcoded visual values. CSS-only change,
  no JS/strings added, so the home initial-JS perf budget
  (scripts/perf-budget.mjs) is unaffected.

## Test

The phone-viewport e2e in e2e/settings-gating.spec.ts now uses a 360×500
viewport where the list must overflow, asserts the dialog computes to
`display:flex` / `overflow:hidden`, asserts `scrollHeight > clientHeight`
and that `scrollTop` moves both programmatically and via a real mouse-wheel
scroll over the pane, and that Đóng stays inside the viewport. The old
conditional "assert only if scrollable" skip is removed.

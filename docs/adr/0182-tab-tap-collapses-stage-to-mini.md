# ADR 0182: Tab tap collapses the stage to the mini-player (nav stays above stage)

Status: Accepted. Supersedes the nav-cover half of ADR 0175; the compact
grade window half of ADR 0175 is unchanged.

## Context

ADR 0175 hid the tabbar (`display: none`) while the full player stage was
open. A first-time user tapping "Học" in the bottom nav during playback
therefore found no way to leave the stage except the small ✕, and never
discovered the one-line mini-player (R9 novice report, point 3). The stage
itself is still fully modal for content — only the nav escapes it.

## Decision

- The tabbar stays visible and tappable above the open stage at every
  viewport (mobile bottom bar, desktop top header): `z-index` above the
  stage, with the stage's content padded clear of the bar (bottom on mobile,
  top on desktop). Tokens only.
- Any tab tap while the stage is open collapses the stage to the
  one-line mini-player (`setSheetOpen(false)`) and navigates; playback is
  NOT stopped. Tapping the mini-player body reopens the stage (ADR 0178,
  unchanged).

## Trade-off

The stage no longer covers the nav, so a sliver of app chrome (the bar the
user already knows) remains visible during playback. Accepted: the escape
route to the mini-player is worth more than a pixel-clean modal, and the
grade row stays pinned clear of the bar. Sample lessons in the library
overflow likewise show one removal item only (the clearly-labelled sample
removal, same persistent `deleteLesson` semantics) instead of two
near-identical red rows — no trade-off, one item was redundant.

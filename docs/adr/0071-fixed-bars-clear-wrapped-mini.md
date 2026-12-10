# 0071 — Fixed bars clear the wrapped mini by the FAB formula

Status: accepted (2026-12-10)

Amends: ADR 0053 (wrapped mini height at narrow widths), ADR 0061 (mini wraps a further row)

Context: At ≤559px the mini wraps to ~320px tall. The guide FAB already clears
that height (`320px + var(--kt-touch-min)`), but two other fixed bars used
fixed single-row offsets: `.save-bar.above-mini` at 154px sat on top of the
wrapped mini while composing a lesson during playback, and `.toast` at a
fixed 150px covered the mini controls whenever a notice appeared.

Decision:

- `.save-bar.above-mini` and `.toast.above-mini` (plus `.toast.second`) lift,
  at ≤559px, by the same token formula the FAB uses:
  `calc(320px + var(--kt-touch-min) + env(safe-area-inset-bottom))`.
  No new hard-coded pixel values beyond that existing formula.
- The toast gets the `above-mini` class from the same `miniOpen` condition
  that lifts the guide FAB in `app-chrome.tsx` (active lesson, stage closed);
  with no mini open the toast keeps its current offset. Above 559px the
  toast lifts by the single-row form of the same formula
  (`156px + var(--kt-touch-min)`), mirroring `.guide-above-mini .guide-fab`.
- `.import-tab` gains `min-height: var(--kt-touch-min)` (inline-flex,
  centred) so the source tabs meet the 48px touch target at every width;
  the bottom underline stays at the tab's bottom edge.

Consequences: save-bar and toast never overlap the wrapped mini at 390px;
Playwright measures save-bar vs mini and toast vs mini bounding boxes at
390px and the import-tab height at 390px and 768px.

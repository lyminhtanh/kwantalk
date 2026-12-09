# 0063 — Mini speed picker: hold picks directly, tap still cycles

Status: accepted (2026-12-09)

Amends: ADR 0059 (stage speed picker; mini keeps tap-cycle), ADR 0061
(named mini speed; mini keeps tap-cycle), ADR 0062 (mini stays minimal)

Context: A cross-platform end-user walk (2026-12-09, point 1) found the mini
player's speed chip only cycles blindly through 0.75 / 1 / 1.25 (`mini-rate`),
while the stage chip already opens a direct picker on hold (ADR 0059, PR70).
Users habituated to YouTube/Spotify mini players expect a menu from the speed
button and otherwise must tap repeatedly without knowing the order.

Decision:

- Holding the mini speed chip (≈500ms pointer-down, the same hold idiom as
  the stage chip in ADR 0059) opens the same picker (`mini-rate-picker`):
  three options labelled with the word and × value (Chậm/Vừa/Nhanh), the
  current rate marked with `aria-pressed`. Choosing applies immediately via
  `setRate` and closes; Esc or tapping outside (transparent backdrop,
  `mini-rate-backdrop`) closes without changing the rate. A hold suppresses
  the tap-cycle on release, so opening the picker never also cycles.
- A short tap still cycles exactly as before (ADR 0059/0061 fast path), and
  the chip keeps its visible word label ("Tốc độ: Vừa").
- The picker reuses the stage picker's markup/classes
  (`.rate-picker-wrap`, `.rate-picker`, `.rate-picker-option`, backdrop) with
  `mini-` testids and one mini-only CSS rule: it anchors to the wrap's right
  edge instead of centring, so its 3×touch-min width cannot overflow the
  390px viewport (the close button sits just right of the chip). It opens
  upward above the mini, clear of the tab bar; while it is open the guide
  FAB lifts by the picker's height (196px, the PR73-style offset pattern in
  globals.css `.mini-rate-picker-open .guide-fab`), so picker and FAB never
  overlap. The mini's own height is unchanged, so no extra shell padding
  was needed; the 390px geometry is rechecked in `player-mini.spec.ts` /
  `bottom-nav.spec.ts`.
- No new rates are added; `RATES` in providers is unchanged. The mini still
  gets no sleep chip (ADR 0062): this ADR only extends the existing speed
  control's hold gesture.

Consequences: mini users can pick a speed directly in one hold + tap, like
stage users, while the fast tap-cycle keeps working. Every picker option is
a `.chip` at ≥48px (`--kt-touch-min`). `player-mini.spec.ts` covers
hold-open / direct-pick / Esc-close / outside-close / tap-cycle on the mini
and the 390px fit (no horizontal overflow, no overlap with the guide FAB or
the tab bar); `bottom-nav.spec.ts` keeps its mini/FAB/tabbar geometry gate.

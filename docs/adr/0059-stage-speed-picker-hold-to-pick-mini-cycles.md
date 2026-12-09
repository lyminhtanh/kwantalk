# 0059 — Stage speed picker: tap cycles, hold picks directly; mini keeps tap-cycle

Status: accepted (2026-12-09)

Amends: ADR 0051/0052 (speed chip on the stage transport + mini, plain-word label)

Context: A cross-platform end-user walk (2026-12-09, point 4) found the speed
control only cycles through the three fixed rates (0.75 / 1 / 1.25), like a
guessing game for users habituated to YouTube's direct speed menu: reaching
"Nhanh" from "Chậm" takes two blind taps.

Decision:

- The stage chip keeps tap-to-cycle as the fast path (`stage-rate` click
  unchanged, plain-word label `Chậm/Vừa/Nhanh · ×` from ADR 0052). Holding
  the chip (500ms pointer-down, same hold idiom as the grade hold) opens a
  small picker (`stage-rate-picker`): three options labelled with the word
  and × value, the current rate marked with `aria-pressed` (pressed chip
  token). Choosing an option applies it immediately via `setRate` and closes
  the panel; tapping outside (transparent backdrop) or pressing Esc closes
  without changing the rate. A hold suppresses the tap-cycle on release, so
  opening the picker never also cycles.
- The mini player keeps tap-cycle only. Its 390px row already carries eight
  controls (open, seek, prev, next, play/pause, replay, labelled loop, rate,
  close measured in `player-mini.spec.ts`); anchoring a picker there would
  crowd or overflow that width. The mini's three rates are one tap away
  each cycle, so the cost is bounded and the ≥48px token targets stay intact.
- No new rates are added; `RATES` in providers is unchanged.

Consequences: stage users can pick a speed directly in one hold + tap, while
the fast tap-cycle and the settings-sheet copy keep working exactly as
before. Every picker option is a `.chip` at ≥48px (`--kt-touch-min`).
`player-mini.spec.ts` covers hold-open / direct-pick / Esc-close /
outside-close on the stage and re-asserts the mini cycle + 390px fit.

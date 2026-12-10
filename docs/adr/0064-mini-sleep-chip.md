# ADR 0064: Sleep-timer chip on the mini player

Date: 2026-12-10
Status: accepted

## Context

ADR 0062 put the sleep preset on the stage but deliberately kept it off the
mini player. A cross-platform PO round (Spotify/YouTube habits) found users
look for the 🌙 chip on the mini first when falling asleep to a lesson, and
conclude it does not exist there.

## Decision

- A compact chip `🌙 Hẹn giờ: Tắt/5 phút/10 phút/20 phút/Cuối câu này` sits on
  the mini player beside the loop and speed chips, visible text naming the
  current preset (`player.sleepChip`, vi/en), `aria-haspopup`/`aria-expanded`,
  ≥48px via the `--kt-touch-min` token.
- Tapping opens the same preset list as the stage/settings
  (Tắt/5/10/20 phút/Cuối câu này); choosing applies immediately via the existing
  `setSleepTimer` and closes. Esc or an outside tap closes without changing
  anything. The two mini pickers (speed/sleep) never open together.
- The picker anchors to the chip's right edge and opens upward, reusing the
  rate-picker tokens; the guide FAB lifts by the taller 5-preset height while
  it is open (`.mini-sleep-picker-open`, mirroring ADR 0063).
- At 390px the mini wraps onto an extra row rather than overflowing; the
  player-mini e2e asserts chip/picker bounds, ≥48px targets, and no
  FAB/tabbar overlap.

## Consequences

Mechanism is untouched: expiry still stops only at sentence boundaries in
`providers.tsx` (ADR 0060). ADR 0062's mini omission is superseded; its stage
chip and settings copy stay as-is.

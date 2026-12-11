# ADR 0115 — Stage transport is one standard row; Khoảng nói stepper moves to Cài đặt phát

Status: Accepted

## Context

Audit-pool C-detail finding C3 (high): on the full-screen stage at 390px the
playback controls wrapped into three misaligned rows — row 1 prev/pause/replay
plus the wide "Tự lặp câu này" chip, row 2 next + speed chip + sleep chip,
row 3 the "Khoảng nói" stepper. There was no shared vertical axis, so the eye
had to scan three rows near the bottom of the screen while listening
(screenshot `04-stage-dang-phat.png` in the audit).

## Decision

- The stage transport (`player-transport` / `reveal-transport` in
  `src/app/app-chrome.tsx`) is now two centred, non-wrapping rows, laid out
  with design tokens only (`globals.css` `.player-transport-row` /
  `.player-transport-chips`, gaps from `--kt-touch-min` / `--kt-space-2`):
  1. the standard transport row — prev, play/pause, next, replay;
  2. one secondary chip row — loop toggle, speed chip, sleep chip (centred;
     it may wrap only in the longest sleep-preset state, never the transport
     row itself).
  Every control keeps the existing ≥48px token touch floor
  (`--kt-touch-min`); no hardcoded sizes are introduced.
- The "Khoảng nói" pause stepper (`stage-pause-stepper`, `pause-dec`/`pause-inc`)
  leaves the transport and lives in the "Cài đặt phát" panel, replacing the
  segmented preset radio there. Same state (`pauseScale`), same testids, same
  labels; nothing is lost, and the panel is the one place pause length is set.
  This corrects ADR 0050's "pause-length steppers live here too" placement.
- The loop chip's visible word shortens to "Tự lặp" / "Đang lặp"
  (`player.loopVisibleOff` / `player.loopVisibleOn`, vi+en "Loop"/"Looping")
  so the chip row fits one line at 390px. The full name stays as the
  `aria-label` (`player.loopSentence`, "Tự lặp câu này"). This amends the
  visible-word part of ADR 0061/0057; the toggle mechanism is unchanged.
- The mini-player is untouched.

## Consequences

- While playing or in reveal, pause length is changed from "Cài đặt phát"
  (available when stopped) instead of beside pause; the segmented sleep and
  order controls in that panel are unchanged.
- E2E updated: `player-mini.spec.ts` (stepper expectations moved into the
  settings panel; loop visible text shortened) and `prompt-text.spec.ts`
  (loop visible text). Mechanisms (replay, loop, rate picker, sleep picker)
  are unchanged.

# ADR 0178: Mini-player is one line — body tap expands, Pomodoro only on the full player

Amends ADR 0175/0176 mini rules (and supersedes the mini control sets of
ADR 0050, 0057, 0065, 0070, 0089, 0168). Owner grill decisions 2026-12-16
after a screenshot showed the mini-player wrapped to two rows with the
Pomodoro chip overflowing the left edge and no obvious way back to the
full player.

## Decision

1. **Body tap expands.** Tapping anywhere on the mini-player body except
   its buttons reopens the full player stage (`setSheetOpen(true)`).
   Buttons stop propagation and keep their own actions.
2. **Exactly one row, icon-only.** The mini-player is a single line:
   lesson thumbnail (cover initial) at the left, bold lesson title (one
   line, ellipsis) with a small subtitle line under it (current sentence
   `x/y`), then at the right end the repeat icon button followed by the
   play/pause icon button last (order refined 2026-12-16 against the
   owner's ElevenLabs reference screenshot). Nothing else — no
   prev/next, no replay-sentence, no rate/sleep/Pomodoro chips, no close
   button, no counter text. Every target is a circular icon button of at
   least the 44px touch token. Repeat state stays perceptible without
   text via filled active styling plus `aria-pressed` and a `title`.
3. **Pomodoro only in the full player.** "Hẹn giờ tập trung" lives in the
   full player's playback settings row; the floating Pomodoro chip shows
   only while the full player is open, never beside/below the mini-player.
4. **Progress stays a top edge.** The thin sentence-seek line remains as
   an overlay on the mini bar's top edge — never a second row.

## Consequences

- `src/app/app-chrome.tsx`: `MiniPlayer` rebuilt to the four elements
  above; mini rate/sleep pickers, mini prev/next/replay/close removed.
  `RepeatScopeButton` gains an icon-only mini variant. Stage playback
  settings gain the Pomodoro entry (`stage-pomodoro`).
- `src/app/pomodoro-host.tsx`: chip gated on the full player being open;
  an open-callback context lets the stage settings row open the panel.
- `src/app/globals.css`: `.mini` is `nowrap`; seek is an absolute top-edge
  overlay at every width; the cover thumbnail always renders.
- E2E: player-mini / player-edge-r7 / repeat-scope / pomodoro assert the
  one-row mini at 360px and 390px, body-tap expansion, repeat toggling
  from the mini, and Pomodoro absent in the mini but present in the full
  player.

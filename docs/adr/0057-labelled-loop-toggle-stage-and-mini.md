# 0057 — Labelled auto-loop toggle on the stage and the mini player

Status: accepted (2026-12-09)

Amends: ADR 0054 (auto-loop toggle for the current sentence)

Context: A novice end-user walk (2026-12-09) flagged the ADR 0054 loop toggle
as the hardest control on the player to recognise: it was a bare 🔁 glyph with
no visible word, so the user feared tapping it by mistake and could not tell
at a glance whether looping was on. The mini player had no loop control at
all, so a collapsed player lost the feature entirely.

Decision:

- The stage toggle gains a short visible word beside the glyph: "Tự lặp"
  ("Loop") while off and "Đang lặp" ("Looping") while on
  (`player.loopShort` / `player.loopOn`). The accessible name stays the full
  `player.loopSentence` ("Tự lặp câu này") and `aria-pressed` is unchanged;
  the on-state is now shown three ways — word change, `aria-pressed`, and the
  pressed `chip` token ink background. The button keeps the ≥48px token
  target (`.chip.loop-btn`, `min-width`/`min-height` from `--kt-touch-min`).
- The mini player gains the same labelled toggle (`mini-loop-sentence`)
  beside its replay button. The mini is a wrapping flex row, so the extra
  labelled chip wraps within the 390px width instead of overflowing it;
  `player-mini.spec.ts` measures every mini button at 390px (≥48px, inside
  the viewport, mini bottom still clear of the tab bar) as the gate. If a
  future mini row stops fitting, the fallback is stage-only per this ADR's
  brief, not squeezing targets below the token floor.
- The loop mechanism is untouched: `loopCurrent` in providers, cleared by
  `goTo`/`stopPlayback`, never persisted (ADR 0054 stop conditions stand).

Consequences: the loop control reads as a named, stateful toggle on both the
full stage and the collapsed mini, with no change to playback behaviour and
no sub-48px targets.

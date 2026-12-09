# 0052 — One-touch replay of the current sentence on stage and mini player

Status: accepted (2026-12-09)

Amends: ADR 0050 / ADR 0051 (stage transport, reveal transport, media mini)

Context: a cross-platform familiarity review found that replaying the current
sentence was not a standing one-touch control: on the main stage it existed
only at the self-grade reveal phase, and on the mini player not at all — a
user who wants to hear the current sentence again had to seek backwards or wait
for the reveal. Spotify/YouTube train the habit "tap replay, hear this again".

Decision:

- A replay button (↻, accessible name `player.replaySentence` — "Nghe lại câu
  này" / "Replay this sentence") sits on every stage transport row beside
  play/pause: the stopped row, the playing listen/speak row, and the reveal
  row (where it replaces the previously phase-only replay button, keeping the
  `reveal-transport` layout of ADR 0051). The mini player gains the same
  one-touch button next to play/pause and the speed chip; at 390px the mini
  wraps via its existing flex-wrap and every target stays ≥48px.
- Behaviour: while a lesson is playing, tapping re-speaks exactly the current
  sentence at the current rate and mode (`replayCurrent`) — the sentence index
  and progress do not move. While stopped, tapping plays only the current pair
  (`playOne(lesson, index)`), again without moving the stored index.
- Deliberately NOT an auto-loop toggle: there is no looping state, no repeat
  mode and no visible on/off state to maintain. The control is a plain
  momentary "hear this again" action, like seeking back to the start of the
  current sentence in a media player. If an auto-loop mode is ever wanted it
  needs its own ADR, a visible active state, and a stop condition.

Consequences: the familiar replay affordance is always one tap away on both
surfaces, in every phase, without changing position, progress or speed.
Targets come from design tokens (`icon-btn`, `--kt-touch-min`); no colours or
sizes are hard-coded.

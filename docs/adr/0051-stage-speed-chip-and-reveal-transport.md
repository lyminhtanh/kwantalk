# 0051 — Stage speed chip on the transport; sentence steppers kept at reveal

Status: accepted (2026-12-09)

Amends: ADR 0050 (full-screen player transport; media-standard mini player)

Context: a cross-platform familiarity review (YouTube/Spotify/ELSA habits)
found two remaining mismatches on the full-screen stage: (1) playback speed
existed only on the mini player and inside the stage settings sheet — a user
landing on the main stage reasonably concludes there is no speed control;
(2) at the self-grade reveal phase the transport row was replaced by the
replay button plus grade buttons, so the previous/next sentence buttons
disappeared exactly while the user is deciding a grade and may want to move
to another sentence.

Decision:

- The speed cycler chip (`{rate}×`, same `cycleRate` behaviour as the mini's
  `mini-rate`) sits on the stage transport beside the play/pause control in
  every state: stopped (beside the play FAB), playing listen/speak (below the
  body), and reveal (beside replay). It is always visible while a lesson is
  open and not ended. The settings sheet keeps its identical chip — no
  feature is removed and both write the same `rate` state.
- At reveal, previous/next sentence buttons flank the replay (↻) button in a
  `reveal-transport` row, alongside the speed chip; the separate playing
  transport row is not rendered in that phase (no duplicate controls). Grade
  buttons, hold-to-grade, hint text and countdown seconds are unchanged.
- Prev/next still commit through `goTo(index±1)`, disabled at the ends and
  during non-lesson playback, exactly as ADR 0050. All targets are ≥48px via
  the `--kt-touch-min` token (`chip`/`icon-btn`), never hard-coded sizes.
  Sentence seek and pause steppers are untouched.

Consequences: speed is discoverable where media users look first (next to
play) without opening settings, and sentence navigation survives the
self-grade moment. The stage transport gains one chip; at narrow widths it
wraps via the existing flex-wrap transport row.

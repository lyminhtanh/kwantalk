# 0050 — Full-screen player transport; media-standard mini player

Status: accepted (2026-12-09)

Context: a cross-platform familiarity review (Duolingo/YouTube/Spotify habits)
found the two heaviest player mismatches: (1) the full-screen stage had no
previous/next sentence buttons beside play — reaching another sentence meant
collapsing to the mini player, even though sentence seek (ADR 0049) already
existed; (2) the mini player was overloaded relative to the media standard
(play/pause + skip + speed), while pause-length control was buried in the
stage settings sheet. PR #39 (seek) landed between that review and this ADR,
closing the slider half of (1); this ADR closes the transport half.

Decision:

- The full-screen stage always shows a transport row while a lesson with
  sentences is open and not ended: ⏮ / play-or-pause / ⏭ flanked by the
  pause-length steppers (−/+). When stopped, the row sits beside the existing
  play FAB; while playing (listen, speak, reveal) it shows under the body with
  a pause button. Prev/next commit through the existing `goTo(index±1)` and
  are disabled at the ends and during non-lesson playback (difficult/practice
  queues), exactly like the stage seek slider. Touch targets are ≥48px via
  the `--kt-touch-min` token (`icon-btn`/`chip`), never hard-coded sizes.
- The pause-length steppers use the existing `neighbourPauseScale` presets
  (0.7 / 1.1 / 1.8) and write the same `pauseScale` state as the settings
  sheet's segmented control, which stays — no feature is removed, and the
  self-grade, hold-to-grade, hint and countdown-seconds behaviour is
  unchanged.
- The mini player follows the media standard: open-cover, sentence seek row,
  ⏮, play/pause, ⏭ and the speed cycler (`rate`×). It carries no pause-length
  chips. At 390px the rate chip shares the button row (the seek row keeps its
  own full-width line above), so the mini stays clear of the tabbar and the
  guide FAB, verified by the bottom-nav geometry spec.

Consequences: sentence stepping is now reachable without leaving the stage in
any playback state; the mini fits one-thumb media expectations. The settings
sheet remains the place for speech order, prompt text and the named pause
presets (Ngắn/Vừa/Dài), while the stage steppers mirror the same state.

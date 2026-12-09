# 0055 — Home "Tiếp tục học" card progress bar

Status: accepted (2026-12-09)

Context: a cross-platform familiarity review (Duolingo/Spotify *Continue
listening* habits) found the Home "Tiếp tục học" card (PR49, ADR 0052) showed
only the text "Câu n/total" with no horizontal progress bar, so the learner
could not see at a glance how far through the Bài they were.

Decision:

- The "Tiếp tục học" card shows a horizontal progress bar
  (`home-continue-progress-bar`, `role="progressbar"`) whose filled fraction
  is the real position within the Bài (`currentIndex / pairs.length`,
  rounded to a whole percent), with `aria-valuemin=0`,
  `aria-valuemax=pairs.length`, `aria-valuenow=currentIndex`, and
  `aria-valuetext` carrying the same "Câu n/total" text. It uses the design
  tokens (`--chip` track, `--green` fill, `--kt-touch-min`-derived height)
  and respects `prefers-reduced-motion`, mirroring the practice bar (ADR 0051).
- The existing "Câu n/total" text stays unchanged beside the bar.
- Which Bài is offered (newest own, not completed, `currentIndex > 0`,
  not the sample) and where its CTA leads are untouched.

Consequences: the learner sees remaining distance on Home at a glance, as in
Duolingo/Spotify continue rails, without any change to resume selection or
destination.

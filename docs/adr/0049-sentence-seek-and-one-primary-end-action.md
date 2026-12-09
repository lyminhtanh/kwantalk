# 0049 — Sentence seek in the player; one primary action on the lesson-end screen

Status: accepted (2026-12-09)

Context: a cross-platform familiarity review (Duolingo/YouTube/Spotify habits)
found two heavy mismatches. (1) The progress bar was display-only: reaching
sentence 20 of a lesson meant tapping ⏭ nineteen times, in both the
full-screen player and the mini player. (2) The end screen showed "Xong rồi"
plus two buttons of equal weight ("Về trang Học" and "Nghe lại từ đầu") and no
suggestion of what to do next.

Decision:

- Seek is by sentence, not by second. Browser/clip TTS has no time axis, so a
  second-based scrubber would be fake. The player stage and the mini player
  each get a range slider stepping over sentence indices; while dragging it
  previews "Câu n/total", and on release it commits through the existing
  `goTo(index)` — landing at that sentence's start, exactly like tapping a
  sentence or ⏮/⏭. Seek is disabled while a non-lesson playback (difficult /
  practice queues) is running, because `goTo` addresses the active lesson.
- The end screen leads with "Xong bài!" and the real graded counts from that
  session (`ended.ok` / `ended.no`). No XP and no streak are shown: the app
  stores no streak data yet, so inventing one would be fake progress. When a
  real streak field exists, it can be added here.
- Exactly one primary (`btn primary`) action per end-screen context:
  the sample lesson keeps "Dán đoạn tiếng Anh của bạn"; a finished lesson with
  a nearest unfinished lesson offers "Học bài tiếp theo" as primary and
  "Nghe lại từ đầu" as the quiet secondary; a finished lesson with nothing
  unfinished offers "Nghe lại từ đầu" as primary and "Về trang Học" quiet.
  Non-lesson sessions (difficult/practice) keep a single primary "Về trang Học".

Consequences: the two equal-weight end buttons are gone; seeking backwards out
of a finished lesson un-completes it through the existing `goTo` semantics
(ADR 0003). Styling uses brand tokens only (`--kt-touch-min` ≥ 48px touch
height, `--kt-font-caption`) with no new hard-coded hex or px values.

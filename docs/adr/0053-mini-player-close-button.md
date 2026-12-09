# 0053 — Close button on the mini player; no swipe-to-dismiss

Status: accepted (2026-12-09)

Amends: ADR 0050 / ADR 0049 (media-standard mini player)

Context: a cross-platform familiarity review found the mini player could not be
dismissed from its own surface: the only path was opening the full stage and
exiting there, which leaves the mini in place. Users trained by Spotify /
YouTube Music look first for a visible ✕ (or a swipe) on a mini player.

Decision:

- The mini player gains a visible close button (✕, class `icon-btn` so the
  touch target is the `--kt-touch-min` token, ≥48px; `data-testid="mini-close"`;
  accessible name `player.closeMini` — "Đóng trình phát nhỏ" / "Close mini
  player"). At 390px the mini wraps via its existing flex-wrap; the new target
  stays ≥48px and the mini still clears the tab bar (rechecked in
  `e2e/bottom-nav.spec.ts`, incl. guide FAB clearance above the taller mini).
- Tapping it runs `closeActiveLesson` in the provider: `stopPlayback()` (the
  same stop as the stage's exit and the mini's pause) plus clearing
  `activeId` and `sheetOpen`, so playback stops and the mini disappears
  without opening the stage. Lesson progress (`currentIndex` / `playPhase`)
  is untouched — reopening the lesson resumes where it left off, exactly as
  after a stage exit.
- Deliberately NO swipe-to-dismiss: the app has no existing swipe/gesture
  pattern to extend, and a horizontal swipe on the mini would fight the
  sentence-seek slider drag and the row of transport buttons, risking
  accidental dismissal (and an accidental seek). The visible ✕ is the safer,
  discoverable affordance; a swipe can be revisited under its own ADR if a
  real gesture pattern (with a conflict-free drag region) exists.
- All other mini controls are unchanged: sentence seek, prev/next,
  play/pause, replay-sentence (↻, ADR 0052) and the speed chip with its plain
  word first (ADR 0052).

Consequences: the mini can be dismissed in one tap from any screen, playback
stops immediately, and no other surface changes. No new state beyond the
existing `activeId`/`sheetOpen`; no colours or sizes hard-coded (tokens only).

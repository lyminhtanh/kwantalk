# ADR 0176: Simplify the player — remove hold hint and text pause button, keep the tour (corrected copy, before-first-play only)

Refines ADR 0171 (inline grade window + hold-to-pause) and ADR 0175 (compact
grade window). Owner grill decisions 2026-12-16, with the owner's correction
the same day ("Yes except 3" = keep the tour, fix its copy, show it only
before the first play, never during grading).

## Decision

1. **Hold affordances removed, gesture kept.** The "Giữ ~½ giây" pill
   (`hold-chip`), the dashed outline around the sentence (`holdable-reveal`),
   and the "Đã nói xong? Bấm…" instruction line (`hold-hint`) are gone from
   the player. Holding the sentence body for ~500ms still pauses the grade
   countdown exactly as before (ADR 0171 mechanism unchanged) — it is just
   no longer advertised on screen.
2. **Text pause/resume button removed.** The "Tạm dừng nhanh" / "Tiếp tục đếm"
   button (`grade-pause-toggle`) is gone. Pause and resume now toggle from
   the same gesture: hold the sentence body to pause, hold it again to
   resume (the hold handler checks the held state). The frozen countdown
   line "Còn N giây (đã tạm dừng)" stays, on one line.
3. **Player tour kept, corrected, gated to before the first play.** The
   first-run coachmarks stay, with copy rewritten to name the controls that
   actually exist (Phát button, hold-to-pause/resume on the sentence,
   Ổn/Chưa ổn, Trước / Nghe lại / Sau) instead of the stale "round middle
   button" description. The tour renders only in the stopped first-open
   state: it is hidden whenever playback is running and absolutely never
   over the grade window (including held). Replays from Cài đặt phát and
   the guide chip still work from the stopped state.
4. **Grade-window transport is minimal.** During the grade window the only
   transport controls are Trước / Nghe lại / Sau, plus the countdown and
   the Ổn / Chưa ổn buttons.

## Consequences

- `src/app/app-chrome.tsx`: no hold pill/hint, no pause button;
  `beginHold` toggles hold/resume by held state; `PlayerTour` receives
  `active` only when the stage is stopped and no grade window is active.
- `src/lib/i18n.ts`: `player.holdChip`, `player.holdHint`,
  `player.holdHintMouse`, `player.gradeResume` keys (vi/en) removed;
  `player.tour*` keys kept with corrected copy.
- E2E: tour shows before first play with the new copy and never during
  grade; player-mini / player-transport-r4 / player-edge-r7 assert no hold
  hint, no pause button, and keep-to-pause resume by holding again.

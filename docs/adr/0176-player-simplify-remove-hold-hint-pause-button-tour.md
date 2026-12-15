# ADR 0176: Simplify the player — remove hold hint, text pause button, and the player tour; keep keep-to-pause

Refines ADR 0171 (inline grade window + hold-to-pause) and ADR 0175 (compact
grade window). Owner grill decisions 2026-12-16.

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
3. **Player tour removed entirely.** The first-run coachmark card
   (`PlayerTour`, its flow/storage modules, settings-sheet and guide replay
   entries, and the `player.tour*` copy) is deleted, not redesigned. The
   guide chat's own onboarding flows are unaffected — they never rendered
   the player tour; only the dead "replay the player tour" entries that
   triggered it were removed.
4. **Grade-window transport is minimal.** During the grade window the only
   transport controls are Trước / Nghe lại / Sau, plus the countdown and
   the Ổn / Chưa ổn buttons.

## Consequences

- `src/app/app-chrome.tsx`: no `PlayerTour`, no hold pill/hint, no pause
  button; `beginHold` toggles hold/resume by held state.
- Deleted: `src/app/player-tour.tsx`, `src/lib/guide/flow/player-tour.ts`,
  `src/lib/guide/flow/player-tour-storage.ts` (+ its unit test).
- `src/lib/i18n.ts`: `player.tour*`, `player.holdChip`, `player.holdHint`,
  `player.holdHintMouse`, `player.gradeResume` keys (vi/en) removed.
- E2E: `player-tour.spec.ts` now asserts absence; player-mini /
  player-transport-r4 / player-edge-r7 assert no hold hint, no pause
  button, and keep-to-pause resume by holding again.

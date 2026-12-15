# ADR 0175: Compact inline grade window — no hint paragraph, secondary transport hidden, player covers bottom nav

Refines ADR 0171 (inline player grade stays; no separate grade screen).

## Decision (owner-confirmed grill, 2026-12-15)

1. **Hint paragraph removed.** The `player.gradeHint` paragraph under the
   Ổn / Chưa ổn buttons ("Bấm đúng một lần: Ổn nếu…") is gone from the player,
   and its i18n keys are deleted. The buttons, countdown bar/ring, and the
   frozen held readout (ADR 0061 / PR #287) are unchanged. No replacement line.
2. **Secondary transport hidden during the grade window.** While the reveal /
   grade window is active (counting, held, or paused), the repeat-scope chip
   ("Lặp lại: chọn câu này hay cả bài"), speed chip (1×), and sleep-timer chip
   ("Hẹn giờ") are not rendered in the reveal transport. Kept: Trước, Sau,
   Nghe lại, the grade pause/resume countdown toggle, grade buttons, and the
   countdown. The chips return automatically when the grade window ends
   (other transport rows are unaffected).
3. **Player stage covers the app bottom nav.** While the full player stage is
   open, the `.tabbar` is hidden and the stage stacks above it at every
   viewport (tokens only). The collapsed mini-player state is unchanged.

## Consequences

- `src/app/app-chrome.tsx`: reveal transport drops the chips row and the hint.
- `src/lib/i18n.ts`: `player.gradeHint` keys (vi/en) removed (`practice.gradeHint` untouched).
- `src/app/globals.css`: `.player-stage` z-index raised above `.tabbar`;
  `body:has(.player-stage) .tabbar { display: none; }`.
3. **Grade block pinned outside the scroll area.** `.player-body` scrolls
   (EN/VI + transport as before), but the grade block — countdown +
   Ổn/Chưa ổn buttons, rendered in `.reveal-controls` after `.player-body` —
   is `position: sticky; bottom: 0` on the stage background, so it stays
   fully visible and tappable without scrolling at short viewports
   (verified at 390×640) and scrolling the body never moves it.

- E2E (`e2e/player-transport-r4.spec.ts`): during grade — no hint, no secondary
  chips, bottom nav not visible; after grading — chips return; at 390×640 the
  grade row is visible without scrolling and stays put when the body scrolls.

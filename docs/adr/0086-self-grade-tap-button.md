# ADR 0086: Tap “Tôi tự chấm” button beside replay on the main stage (no mini-player change)

## Status

Accepted.

## Context

Entering self-grade on the main listening stage required holding a finger on the sentence for about half a second to pause the grade countdown before tapping Ổn / Chưa ổn (ADR 0056 hold hint). A slow or unsteady hand can miss the hold or overshoot it, and the countdown keeps running (novice PO #23 điểm 3; elderly phone-user PO, điểm 2, repeated). The mini player is unchanged: it has no self-grade entry of its own, so nothing there needs the button.

## Decision

1. Add a visible text button `player.selfGrade` (“Tôi tự chấm” / “Grade myself”) in the main stage reveal transport (`data-testid="self-grade-tap"`), immediately beside the replay-sentence (play-again) button. It uses the existing `.btn` class plus `.self-grade-tap { min-height: var(--kt-touch-min) }` (48px design token; no hard-coded colours or sizes).
2. One tap calls the existing `holdGrade()` — the exact signal a successful 500ms hold dispatches — so the countdown pauses (`gradeHeld`) and Ổn / Chưa ổn settle the grade, identically to the hold path. After the tap the button is removed (`!gradeHeld`) instead of sitting dead.
3. The hold gesture itself is untouched: the holdable sentence, its 500ms timer, and the hold-hint wording all stay for users who already know them. The button is rendered only in the stage reveal transport, which is the single place `holdResolve` is armed — the mini player shares none of this JSX, so it is not affected.

## Consequences

- A learner with a slow or shaky hand enters self-grade with one ordinary tap, no timing skill needed; the countdown pauses exactly as after a successful hold.
- Users who learned the hold keep it working unchanged (covered by the same Playwright spec).
- In the reveal transport the button occupies one more slot in a wrapping flex row; at phone widths it wraps below the icon buttons rather than shrinking any target below the 48px token.

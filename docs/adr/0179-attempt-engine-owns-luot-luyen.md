# ADR 0179: Attempt engine as the seam owning a Lượt luyện

## Context

One Lượt luyện — listening to a Câu, speaking it back in its Khoảng nói, and
reaching a Tự đánh giá — was decided in three places: the player's grade loop
in `providers.tsx` (freeze/resume, expiry auto-grade, tap races), the same
countdown math duplicated in app-chrome's GradeCountdown/SpeakCountdown
ref-tick bodies, and the mic-error self-grade fallback re-derived in
`practice.tsx`. `grade-auto.ts`/`score.ts` already held the pure leaf logic
(attempt scoring, auto-grade threshold, freeze/resume arithmetic) but no
module owned the resolution of one Câu: which outcome wins (tap, expiry,
machine, mic error), and what notice it carries.

## Decision

1. **`src/lib/attempt-engine.ts` is the attempt engine module.** Its
   interface is small: feed listen-adapter outcomes in
   (`{heard} | {silent} | {error}` via `ingest`), resolve exactly once via
   `tap(ok)`, `expire()`, or `micError()`, and read a plain
   `Resolution {source, ok, attempt, notice}`. The engine owns the last
   non-silent attempt, the ADR 0171 expiry rule (>= 0.90 Ổn from the last
   attempt; silent/none Chưa ổn naming itself), tap-overrides-auto, and the
   ADR 0048 mic-error fallback (self-grade, no fabricated verdict).
2. **One deadline countdown module** (`createDeadline` in the same file):
   freeze keeps the remaining budget, resume re-arms that budget on a new
   clock. The player grade loop and app-chrome's unified
   `useDeadlineCountdown` hook (backing both GradeCountdown and
   SpeakCountdown) compute display and budget through it, delegating to the
   existing `grade-auto.ts` leaf math, which stays unchanged.
3. **Player (`providers.tsx`) and practice (`practice.tsx`) become thin
   adapters** over the engine: they own side effects only — listen/TTS
   adapters, `withAttempt`/`withGrade` persistence, notices (same i18n keys),
   playback races. Pure helpers (`score.ts`, `grade-auto.ts`,
   `withAttempt`/`withGrade`) are unchanged.

## Consequences

- Behaviour is user-visibly unchanged: same strings, timing semantics, and
  ADR 0171/0175/0176/0177 outcomes; the existing e2e suite is the regression
  net, and `attempt-engine.test.mjs` pins the seam.
- Depth/locality: resolution rules for a Lượt luyện now live in one module
  behind a small interface instead of being re-derived per caller; a change
  to expiry or fallback rules is fixed once, everywhere.
- Deliberately left duplicated: providers still resolves tap/hold/playback
  races itself (the engine decides outcomes, not async playback), and
  `lastAttemptRef` remains because the listen capture path predates the
  grade window; the engine ingests its heard text at expiry.

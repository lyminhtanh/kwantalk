# 0095 — Practice listening waits for a "Tôi đã sẵn sàng" tap before mic + countdown

Context: in speaking-mode practice (`src/app/practice.tsx`), the Vietnamese prompt was spoken and the microphone opened immediately with a 6-second countdown, auto-retrying up to 3 times after a fixed 1.2s pause (PO S17, elderly slow-handed user). Learners had no moment to get ready, and retries blurred into each other.

## Decision

1. **New `ready` phase before every attempt**: after the prompt (and after each non-correct attempt) the session parks on a large primary button (`practice-ready`, `.btn.primary` ≥52px via `--kt-touch-primary`, full width) instead of opening the mic. Only the tap starts the existing `listen({windowMs: LISTEN_MS})` and the countdown effect, unchanged.
2. **Retries are user-paced too**: the fixed 1.2s auto-retry wait is removed; each retry parks on the ready button labelled "Nghe tôi nói lại (vẫn câu này)" / "Listen to me again (same sentence)" (`practice.readyAgain`), so the learner controls every attempt and knows it is the same sentence. First attempt reads "Tôi đã sẵn sàng" / "I'm ready" (`practice.ready`).
3. **Countdown warning (S17 point 3, same spot)**: at ≤2s a plain-language "Sắp hết giờ!" / "Almost out of time!" line (`practice.almostOutOfTime`) appears beside the seconds, so running low is readable without staring at the digits.
4. **Cancellation safety**: skip/close/restart and effect cleanup release the parked promise after bumping the run id, so a parked loop always exits via its `alive()` check and never records a late attempt.
5. **Unchanged**: self-grade fallback on mic error, scoring, `MAX_TRIES`, grading/schedule intervals, and the model-answer playback after the attempts end.

## Verification

- `e2e/my-lessons.spec.ts` (speaking practice): asserts the ready button appears after the prompt with no `practice-seconds-left` element before the tap; taps it and observes the countdown as before; first sentence: wrong → retry button → tap → correct; second: ready tapped per attempt (retry label) through lần 3/3 to the summary.
- lint / typecheck / unit / worker tests pass; perf budget checked (one button + one string, no new payload).

## Out of scope

Changing the 6-second window, `MAX_TRIES`, or the countdown digits themselves; replaying the Vietnamese prompt from the ready park (a learner who wants it again can skip/re-enter).

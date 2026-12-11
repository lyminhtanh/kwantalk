# 0131 — One deadline for the speak ring and the microphone window

## Context

Audit measurements (level "Vừa", `pauseAfterMs` = 5,830ms) found three clocks for one moment:

- the countdown ring ran `pauseAfterMs` (5.83s) from its own mount time;
- the microphone listened for `pauseAfterMs + 2000` (7.83s) — exactly 2s longer than the ring;
- inside `listen.ts`, a settle timer (2s after a final segment) could close the mic *before*
  either deadline during a hesitant mid-answer pause, while a hard overrun cap
  (`windowMs + 3000`) could cut the mic mid-speech with no warning and no visible change.

So the ring could empty while the mic was still live, the mic could die while the ring still
showed seconds, and a learner who started speaking near the end could be cut off silently.

## Decision

There is **one deadline**, owned by a pure window state machine (`src/lib/listen-window.ts`):

- It starts at `startedAt + windowMs` where `windowMs` is exactly the step's `pauseAfterMs`
  (the `+2000` is gone; pause levels and scoring behaviour are unchanged).
- Fresh speech — an interim result or a settled segment — may only push the deadline later, to
  `now + SETTLE_MS` (2s, unchanged). Activity never shortens it, so a mid-answer pause can no
  longer close the mic early, and speech arriving near the end extends the window (and the ring)
  instead of being cut by a hard cap. The window ends when the deadline passes while nobody is
  speaking; continued speech keeps it open, silence (≥ settle gap past the last activity) ends it.
- `listen()` reports the initial deadline and every extension via `onDeadline`; providers store
  it as `speakWindow` and the speak ring counts down to that same timestamp — seconds text and
  ring fraction both derive from it, so the ring visibly stretches when speech extends the window.
- While the mic is on, the speak phase shows a pulsing red dot next to the speaking label
  (token `--danger`, reusing the `rec-pulse` keyframes, still under reduced-motion rules) so it
  is always obvious the microphone is live.

## Consequences

- Ring empty ⇔ mic closed. No 2s tail where the mic listens invisibly, no early settle cut.
- A short answer now waits out the full pause window instead of ending ~2s after the first
  phrase; that is the price of one honest clock, and it matches what the ring always showed.
- Speaking continuously keeps the window open (bounded by silence, not by an arbitrary cap);
  cancelling, errors, and the "Xong rồi" skip still end it immediately via the existing paths.
- One-shot callers without a ring — the guide mic (`windowMs` 10s) and the practice dialog
  (`LISTEN_MS` 6s) — pass `settleEnds: true` to `listen()` and keep the pre-0131 behaviour
  exactly: a final segment finishes the window after the 2s settle gap, fresh interim cancels
  that settle, and a hard cap at `windowMs + 3000` bounds continuous speech. The shared
  deadline only governs the player's speak phase.
- Perf gate (ADR 0046): after rebasing onto the #195/#196 main, home initial JS measured
  279,841 B gzip against the 279,424 B budget. Instead of raising the budget, the player now
  lazy-loads `@/lib/listen` (dynamic import inside the speak step, as the guide already did),
  which takes `listen-window` and the transcribers out of the home chunks: 278,709 B, PASS
  with the budget unchanged. The speak ring tolerates the brief load by clearing `speakWindow`
  until `onDeadline` fires.

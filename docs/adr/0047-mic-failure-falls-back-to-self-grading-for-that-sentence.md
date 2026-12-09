# 0047 — A microphone failure during a turn must fall back to self-grading for that sentence

Status: accepted

When speech recognition fails mid-lesson (permission denied, service error), speaking mode turns itself
off so later sentences do not repeat the error. That part was already correct. But the self-grade step
that follows each sentence only ran while the player sheet was open, so a learner in the collapsed mini
player lost that sentence's grade entirely: no self-mark, no attempt recorded, and the progress data
silently had a hole. The failure notice also vanished after six seconds and the only way back to speaking
mode was leaving the lesson for Settings.

## Decision

1. A microphone failure on a sentence forces the player sheet open for exactly that sentence (and the
   self-grade loop runs for it via the failure flag as well as the open sheet), records the learner's
   self-grade through the same `withGrade` path as the existing sheet-open grading, and shows the
   existing `practice.micFailSwitch` message. Silence is unchanged: a silent attempt is still not scored
   and never forces self-grading.
2. The failure stays visible for that sentence — the notice does not auto-clear while the learner is on
   the failed sentence — and the player shows an inline "turn the microphone back on" action instead of
   sending the learner to Settings. Retrying re-asks for the microphone and restores the speaking mode
   that was on before the failure (that mode was enabled in Settings, with its consent, before the
   failure; retrying only re-checks permission). The restored mode applies from the next sentence.
3. "Silent" and "microphone error" are labelled differently in the player: silence says nothing was
   heard and explicitly was not scored; a microphone error says the sentence was not scored because of
   the microphone, not because the answer was wrong, and offers the retry.

Speaking stays off for the remaining sentences until a successful retry, so a broken microphone is
still only reported once per failure.

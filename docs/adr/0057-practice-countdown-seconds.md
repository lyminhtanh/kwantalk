# Practice speaking phase shows remaining seconds in plain words

Cross-platform PO feedback: the player already shows "Còn {n} giây" inside its countdown ring (ADR 0048), but the difficult-sentence practice session (`practice.tsx`) only said listening was in progress — a learner used to ELSA/Duolingo timers could not tell how long they had to speak.

Decision: during the practice `listening` phase only, render the same plain-words line next to the existing listening instruction — "Còn {n} giây" / "{n} seconds left" (`player.secondsLeft`, no new string) — at the existing `BRAND_FONT.countdown` token (`--kt-font-countdown`, via `.practice-countdown-seconds`). Seconds tick from `LISTEN_MS` (the 6s window `listen()` already uses per attempt) on a 200ms interval, restarting each attempt, mirroring the player's `SpeakCountdown` cadence. Practice has no countdown ring, so no ring is added — text only, beside the current hint.

Scoring, hints, skip and self-grade behaviour (PR45/PR62, ADR 0011) are unchanged: the counter is display-only and never gates or extends the listening window.

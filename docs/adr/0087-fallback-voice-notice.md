# 0087 — Announce a fallback-voice switch once per session

Context: PR #131 (ADR 0085) made speech resilient — wait for `voiceschanged`, remap a stale `voiceURI`, and a per-utterance watchdog that downgrades to the next engine when an utterance hangs. But when the downgrade succeeded, nothing told the learner. `notifyFallback` in `src/app/providers.tsx` only reported a broken cloud voice; falling back to the browser voice (or any other next engine) was silent, so the learner heard an unfamiliar voice with no explanation (cross-platform PO, session 18).

## Decision

1. **One notice per fallback transition**: `notifyFallback` in `providers.tsx` keeps a session-lifetime `fallbackNotifiedRef` boolean, so a long playback that falls back on every sentence gets one notice, not one per chunk.
2. **Wording**: the existing `notice.cloudVoiceFail` key is retitled to the generic backup-voice wording (vi "Đang dùng giọng dự phòng." / en "Using a backup voice.") instead of adding a new key — the only fallback pair today is cloud→browser, and the generic text is truthful for clip misses, quota failures, and any future pair. This also keeps the home bundle under the ADR 0046 perf budget, which a new ternary + two i18n entries breached by ~0.1 KiB gzip. Reusing the existing notice/toast mechanism.
3. **No threshold change**: the 12 s watchdog floor from ADR 0085 is untouched in this PR; only the silence after a successful downgrade is removed.

## Verification

Unit test (`src/lib/speech/engine.test.mjs`, following the existing mocked-engine pattern): three consecutive cloud→browser fallbacks through `speakWithFallback` with a once-per-session guard produce exactly one notice. The notice itself renders through the existing toast in `providers.tsx`, whose i18n keys are covered by the vi/en parity in `src/lib/i18n.ts`.

## Out of scope

Changing the watchdog floor, the engine order, or cloud-voice quota behaviour; announcing a fallback before the next engine has actually taken over.

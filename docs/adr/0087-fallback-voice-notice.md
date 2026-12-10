# 0087 — Announce a fallback-voice switch once per session

Context: PR #131 (ADR 0085) made speech resilient — wait for `voiceschanged`, remap a stale `voiceURI`, and a per-utterance watchdog that downgrades to the next engine when an utterance hangs. But when the downgrade succeeded, nothing told the learner. `notifyFallback` in `src/app/providers.tsx` only reported a broken cloud voice; falling back to the browser voice (or any other next engine) was silent, so the learner heard an unfamiliar voice with no explanation (cross-platform PO, session 18).

## Decision

1. **One notice per fallback transition**: `createFallbackNoticeGate` (`src/lib/speech/engine.ts`) returns true only for the first `failed→next` pair. `notifyFallback` in `providers.tsx` uses a session-lifetime gate ref, so a long playback that falls back on every sentence gets one notice, not one per chunk.
2. **Wording**: a real cloud-engine failure keeps the existing specific `notice.cloudVoiceFail` ("Cloud voice failed or is out of quota. Using the browser voice."). Every other fallback — including an expected clip miss on a device without a Worker, and any non-cloud engine downgrade — shows the new generic `notice.backupVoice` (vi "Đang dùng giọng dự phòng." / en "Using a backup voice."), reusing the existing notice/toast mechanism.
3. **No threshold change**: the 12 s watchdog floor from ADR 0085 is untouched in this PR; only the silence after a successful downgrade is removed.

## Verification

Unit test (`src/lib/speech/engine.test.mjs`, following the existing mocked-engine pattern): three consecutive cloud→browser fallbacks through `speakWithFallback` + the gate produce exactly one notice; a different pair notifies once again. The notice itself renders through the existing toast in `providers.tsx`, whose i18n keys are covered by the vi/en parity in `src/lib/i18n.ts`.

## Out of scope

Changing the watchdog floor, the engine order, or cloud-voice quota behaviour; announcing a fallback before the next engine has actually taken over.

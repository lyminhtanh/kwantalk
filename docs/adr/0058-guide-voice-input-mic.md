# 0058 — Guide chat gets a microphone button fed by the existing one-shot listen()

A user fluent with ELSA/Duolingo-style apps asked the guide assistant a question by voice and found only a text box: the guide chat (`guide-chat.tsx`) had no mic affordance, so "assistant only takes typed text" was the whole experience. The app already had a one-shot listening path — `src/lib/listen.ts` (`listen()`, used by practice speaking) over the browser `Transcriber` (`src/lib/transcribe/browser.ts`) — so the guide reuses it verbatim instead of inventing a second recognition API.

Decision: when the browser exposes `SpeechRecognition`/`webkitSpeechRecognition`, the guide input row shows a mic button (≥48px via `--kt-touch-min`, design tokens only, labelled "Nhập câu hỏi bằng giọng nói", `aria-pressed` while listening). Tapping it runs `listen({ lang: "vi-VN", allowNetwork: false, windowMs: 10000 })` — the same on-device path practice uses — appends the heard words to the question box (`appendTranscript` in `src/lib/guide/voice-input.ts`), and never submits; the learner still taps send. A failed or silent listen shows a short plain-language notice (`voiceErrorNotice`) and changes nothing typed. The listening pulse animates only under `prefers-reduced-motion: no-preference`. No audio leaves the existing recognition mechanism, and no new network consent is introduced (`allowNetwork: false`).

Alternatives: a dedicated `SpeechRecognition` in the guide component (rejected: duplicates the engine the app already owns); auto-sending the transcript (rejected: mishearing would ask the wrong question with no chance to fix).

Test: unit tests cover append/error wording (`voice-input.test.mjs`); a Playwright spec mocks `SpeechRecognition` (fixture in `e2e/fixtures/speech.ts`) and asserts the box is filled and nothing is sent.

Rollback: remove the mic button, `voice-input.ts`, and this ADR's spec; no data changed.

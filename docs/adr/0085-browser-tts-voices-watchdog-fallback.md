# 0085 — Browser TTS waits for voices, remaps stale voices, and times out loudly

Context: on a Pixel 10 with Chrome, the Learn screen showed a toast saying the browser cannot read speech, and the on-device voice stopped sounding altogether ("no longer working" — it used to work). Diagnosis against the code found four defects, none of which requires the device to reproduce:

1. `browserEngine.speak()` never waited for voices: it looked the stored voice up in an immediate `getVoices()` (empty on Chrome Android's first call) and spoke voiceless. Only `listVoices()` waited, and only 1.5 s.
2. A hung utterance is silent on Chrome Android — no `onend`, no `onerror` — so playback waited forever instead of failing into the fallback chain.
3. A stored `voiceURI` from another session/device that no longer exists was silently dropped to "no voice", with no same-language remap.
4. `playPairs` refused to start whenever `speechSynthesis` was absent, even when a configured cloud voice was registered and could have spoken — and the "unsupported" wording is only true when `speechSynthesis` really is absent (PR #85 already made playback failures use the neutral `notice.playbackFail`).

## Decision

1. **`speak()` waits for voices first** (`loadVoices`, up to 3 s for `voiceschanged`) before picking a voice or handing the utterance to `speechSynthesis.speak()`. An empty result after the wait still speaks with `lang` set — the engine is not declared dead just for slow voices — but the watchdog below decides failure.
2. **Voice remap**: `pickBrowserVoice` (only when a voice was stored) prefers the exact stored `voiceURI`, then an exact-language voice, then a same-base-language voice. A stale URI degrades to a sensible voice on this device instead of silence; with no stored choice it returns nothing and the browser default by `lang` is used exactly as before (the e2e speech mocks pin this).
3. **Watchdog**: each utterance gets `utteranceWatchdogMs` = expected spoken time (~150 wpm at rate 1, scaled by rate) + 8 s grace, floored at 12 s and capped at 60 s. On expiry the engine cancels synthesis and rejects, so `speakWithFallback` downgrades to the next engine (cloud voice when configured and registered ahead of the browser) instead of hanging.
4. **Truthful refusal**: `playPairs` shows `notice.speechUnsupported` only when `speechSynthesis` is absent **and** no non-browser engine supports English; when `speechSynthesis` exists, failures surface as `notice.playbackFail` as before. Good-path behaviour is unchanged: when the browser voice speaks, the result is identical to before.

No storage keys change: voice preferences (`kwankii.voiceprefs`-family keys via `speech/prefs.ts`) keep their shape; only the in-memory resolution of a stored ID against the current device's voices changes.

## Verification

Unit tests (`src/lib/speech/browser.test.mjs`, mocked `speechSynthesis`): voice remap for a stale URI, watchdog bounds, `loadVoices` waiting for `voiceschanged` and timing out empty, `speak()` assigning the remapped voice after the wait, and a silent hang rejecting via the watchdog (fake timers). The Pixel 10 hang itself cannot be reproduced on a desktop/CI browser; the watchdog and voice-wait are justified by the code paths above plus Chrome Android's documented `voiceschanged`/hang behaviour, and are covered by the mocked tests.

## Out of scope

Reordering the engine chain (cloud already registers ahead of the browser per ADR 0040); changing chunking (`chunksForSpeech` already splits long text); any change to cloud-voice config or quota behaviour.

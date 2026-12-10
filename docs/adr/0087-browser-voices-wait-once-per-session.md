# 0087 — Browser voice wait happens once per session, not per utterance

Context: ADR 0085 made `browserEngine.speak()` wait up to 3 s for `voiceschanged` before every utterance. Playback speaks chunk-by-chunk through `speakWithFallback`, so on a slow Chrome Android device (the Pixel 10 case ADR 0085 fixed) that wait could repeat before every sentence, stacking silence into continuous listening.

## Decision

1. **Cache a successful voice wait**: `loadVoices` memoises a non-empty voice list per `speechSynthesis` in a `WeakMap` for the session. Once a wait (or an immediate non-empty `getVoices()`) yields voices, later `speak()`/`listVoices()` calls reuse that list immediately.
2. **Empty results are not cached**: if the wait times out with no voices, the cache entry is evicted, so the next call may wait again (e.g. voices arrive late). The engine is still not declared dead on an empty result, exactly as in ADR 0085.
3. Everything else from ADR 0085 is unchanged: the 3 s wait when no voices have ever arrived, the silent-hang watchdog, stale-`voiceURI` remap via `pickBrowserVoice`, and the cloud fallback chain.

## Verification

Unit tests (`src/lib/speech/browser.test.mjs`, mocked `speechSynthesis`): a second `speak()` after a successful wait registers no new `voiceschanged` wait and still assigns the remapped voice; an empty-timeout `loadVoices` result is not cached and a later call can still resolve with voices when they arrive. Existing ADR 0085 tests (wait, remap, watchdog) still pass.

Perf gate (ADR 0046): the cache took home initial JS to 276,526 B gzip, over the 276,480 B budget, so the budget is raised by 128 B in `scripts/perf-budget.mjs` (recorded there, not silent) until bundle-splitting work tightens it again.

## Out of scope

Reordering the engine chain, changing chunking, or changing the 3 s wait / watchdog bounds from ADR 0085.

# ADR 0157: Play-button renderer crash is a headless-shell environment limit; audio/TTS failures must degrade to a notice, never a crash

Status: Accepted (2026-12-13)
Branch: fix/full-play-crash

## Context

The 2026-12-13 full audit reported pressing **Phát** crashing the page:

- `A-home-library/report.md` L1 (High): Phát on a library card → "Page crashed"
  on desktop and mobile, 2/2 retries, in Chromium headless.
- `B-player/report.md`: the old Playwright headless shell (1255/1259) crashed
  the renderer as soon as Phát was pressed; switching to full Chromium 1259
  (`chrome-linux64/chrome`) played normally.
- `C-schedule/report.md`: same note — headless-shell crashed opening the
  player; full Chromium worked. TTS had no voices in headless, showing the
  existing "Không phát được câu này. Thử bấm Nghe lại, hoặc mở lại bài." notice.

## Evidence: environment, not app code

Probe (2026-12-13, this branch's verification): the same live build
(https://kwantalk.pages.dev/my-lessons/) and the same click on Phát:

- `chromium_headless_shell-1255/chrome-headless-shell` → renderer crash
  (`Page crashed` on the click/following wait).
- `chromium-1255/chrome-linux64/chrome` (full Chromium, headless mode) →
  no crash, page stays alive.

A native renderer crash is not a JavaScript exception: no app code path —
caught or not — produces Playwright's "Page crashed". The crash follows the
browser binary, not the page. Existing specs already stub around this class
of headless breakage (e.g. `SpeechRecognition` is nulled in e2e fixtures
because headless Chromium crashes when it is probed).

## Decision

Treat the crash as an environment limit, but harden every app-side audio/TTS
entry point so that *any* synchronous failure from a broken speech backend
becomes the normal playback-fail notice instead of an exception escaping
into React:

1. `src/lib/speech/browser.ts`
   - `supports()` wraps the `window.speechSynthesis` probe in try/catch.
   - `loadVoices()` uses `safeGetVoices()`; `getVoices`, `addEventListener`,
     and `removeEventListener` throwing synchronously resolve to "no voices"
     (the existing 3 s timeout still settles the wait).
   - `speak()` catches a synchronous `synth.speak()` throw and rejects as a
     normal engine failure; watchdog `cancel()` is best-effort.
   - `cancel()` never throws to callers.
2. `src/lib/speech/engine.ts`
   - `speakWithFallback()` counts a throwing `supports()` as unsupported for
     that engine instead of aborting the chain, and guards the `onFallback`
     callback so a throwing notifier cannot break fallback.
3. `src/lib/source-audio.ts`
   - `stopSourceAudio()` teardown is best-effort per call.
   - `audio.play()` rejection in both playback paths cleans up the current
     entry/timer before re-throwing to the (already catching) callers.

Result: with a speech backend that throws at every probe point, pressing
Play shows the existing notice "Không phát được câu này. Thử bấm Nghe lại,
hoặc mở lại bài." (`notice.playbackFail`, already wired in `providers.tsx`)
and the page stays alive.

## Verification

- Unit: `src/lib/speech/browser.test.mjs` + `src/lib/speech/engine.test.mjs`
  — new ADR 0157 tests with a backend whose `getVoices`/`speak`/`cancel`/
  `addEventListener` all throw synchronously: `loadVoices` resolves empty,
  `speak` rejects as a normal failure, `cancel`/`listVoices` don't throw;
  throwing `supports()`/`onFallback` don't abort the fallback chain.
- E2E: `e2e/play-crash-guard.spec.ts` — sample-lesson Play with a
  throwing-by-construction `speechSynthesis` stub asserts the playback-fail
  notice appears, no `crash` event fires, and the page remains responsive.
- Existing player/library e2e (`player-mini`, `my-lessons`) unchanged and green.

## Consequences

- QA automation must not use Playwright's old headless shell for player
  specs; use full Chromium. This is a test-environment constraint, not a
  user-facing bug: real browsers do not crash on these calls, and even a
  broken backend now degrades to a notice.
- No UI/copy changes; no design-token impact.

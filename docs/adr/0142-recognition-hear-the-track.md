# 0142 — Recognition must hear the track: audible playback, transient restart, honest processLocally

Status: accepted (bug fix, both import paths produced zero sentences)

## Context

Two Add-lesson input paths were dead in production — microphone recording and
audio-file upload both ended with "Không nhận ra câu nào":

1. `src/lib/transcribe/browser.ts` called `recognition.start(track)`. The standard
   `SpeechRecognition.start()` takes **no arguments**; Chrome silently ignores a
   track argument and keeps listening to the default microphone. A file (played
   silently into an `AudioContext` destination in `trackFromFile`) or a tab track
   therefore reached no microphone at all.
2. `onerror` set `stopping = true` for every error except `no-speech`/`aborted`,
   so one transient `network` error killed the whole session even though `onend`
   already had a restart loop.
3. `if (!options.allowNetwork) recognition.processLocally = true` forced on-device
   mode even when the language pack was not installed/available, failing instantly.

## Decision

- **Track-feeding is feature-detected, never assumed**: only when
  `Recognition.prototype.start.length >= 1` is the track passed to `start(track)`.
  Otherwise, for tab/file sources (`playbackTrack`), the track is played through
  an `<audio>` element (`srcObject`) so the default microphone hears what the
  user hears. Microphone source never gets audible playback.
- **Error classification**: fatal (`not-allowed`, `service-not-allowed`,
  `language-not-supported`, `bad-grammar`) stop and report immediately.
  Transient (`network`, `no-speech`, `audio-capture`, `aborted`) restart via the
  existing `onend` loop; only a streak of 5 consecutive `network`/`audio-capture`
  failures with no segment between them gives up, reporting that last real cause.
- **processLocally gating**: with network allowed it is never forced. Without
  network, it is set only after `available({processLocally: true})` returns
  `"available"` (browsers without that API keep the legacy behaviour — the
  engine itself reports `language-not-supported`); when the API reports no
  usable pack the session fails fast with `on-device-unavailable`
  (plain-language message naming the consent/install/upload next steps) instead
  of an opaque recognition failure. Consent checkbox behaviour is unchanged.

## Consequences

File/tab recognition now depends on the speakers→microphone acoustic path on
browsers without track-feeding, which is the standard-API reality; volume matters
and the existing no-sentences message already says so. Unit tests
(`src/lib/transcribe/browser.test.mjs`) cover arity detection, audible playback,
transient restart, fatal stop, and both processLocally branches; e2e
(`e2e/recording-recognition.spec.ts`) covers mic and file paths with a mock
Recognition.

# 0095 — Stop playback only after capture succeeds, not before permission

Status: accepted (2026-12-10)

Context: ADR 0070 required `begin("tab" | "microphone")` to stop app playback
so TTS cannot bleed into a recording, and the code called `stopPlayback()`
before `captureMicrophoneAudio()` / `captureTabAudio()`. A PO session (S11,
long-term recorder habits) found the ordering wrong: click Record, refuse
the microphone (or cancel the tab-share picker, or a device/track is
missing), and the lesson that was playing is stopped anyway — its place is
lost even though nothing was recorded. The tab branch shares the same
`begin()` line, so it had the identical defect: cancelling
`getDisplayMedia` also killed playback.

Decision:

- In `begin()`, obtain the capture track first (`captureMicrophoneAudio()`
  or `captureTabAudio()`), and only then — for non-file sources — call
  `stopPlayback()`, immediately before `recordTrack()` starts capturing.
  Permission denied, picker cancelled, unsupported, and no-track failures
  throw before the stop, so current playback (and its position) survives a
  failed attempt untouched.
- The ADR 0070 purpose is preserved: between capture succeeding and
  `stopPlayback()` no recorder or recognition session has started yet, so
  no app audio can be captured. `begin("file")` still never stops playback.

Consequences: the recording e2e now asserts (a) with playback running,
refusing the microphone and cancelling tab share both leave speech pending
and uncancelled while showing the plain error; (b) the existing ADR 0070
test still passes — a successful microphone capture stops playback before
recording while the mini-player stays mounted.

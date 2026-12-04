# Transcribe recordings with the browser and keep the source audio on the device

A learner can record a browser tab or upload an audio file, and Kwankii turns it into a lesson draft. Speech is converted to text by the browser's own `SpeechRecognition` behind a `Transcriber` interface, not by a Cloudflare model, so it needs no Worker and costs nothing. A Whisper engine can be added later behind the same interface. The audio is kept in the browser's IndexedDB, linked to the lesson, and is never uploaded or shared by the app. The cost is weaker recognition than Whisper, no per-sentence timestamps, and real-time processing, so a 10 minute recording takes 10 minutes. Per-sentence "play original" uses the time each result arrived, so it is approximate.

## Consequences

- Chrome may send audio to its recognition service. The app prefers on-device recognition and asks for consent before using the network mode.
- Backup files do not contain audio. Audio does not move to another device.
- The stored audio is a copy of whatever the learner recorded, which may be copyrighted. The app offers no export or sharing of it and says so before recording.

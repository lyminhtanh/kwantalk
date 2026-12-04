---
status: accepted, amended by ADR 0004
---
# Use browser speech for user-created lessons

User-created lessons use the browser's built-in speech synthesis instead of a remote text-to-speech service in the first release. This keeps custom lesson playback local and avoids adding an audio backend, while accepting that voices and background playback vary by browser and device.

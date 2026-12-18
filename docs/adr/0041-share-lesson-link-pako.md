# ADR 0041: Share lesson link with pako compression

## Status
Accepted

## Context
The grill session (Q7, Q8, Q9) confirmed the following decisions for sharing a lesson:
- **Q7**: Compress (gzip+base64) and block lesson > limit with clear message (option c).
- **Q8**: Original audio does not go into the link; listener hears via TTS (option a).
- **Q9**: Open read-only + "Save to my library" button to keep the lesson.

## Decision
- **Compression**: Use `pako` (gzip + base64) to compress the lesson JSON into the share URL. If the compressed size exceeds the URL limit (~30-60k characters), drop embedded images/audio and show a clear notification to the user.
- **Audio**: Original audio is **not** included in the link; the recipient listens via TTS on their device, respecting the original audio is only on the sender's machine.
- **Player mode**: The shared link opens the player in **read-only** mode with a **"Save to my library"** button so the recipient can copy the lesson into their own library.
- **Images**: If after compression the URL is still too large, images are omitted and the user is notified.
- **Legacy lessons**: Lessons created before this ADR keep their existing display (no span target added).

## Consequences
- Share URL length is now bounded by compression; most text-only lessons fit, heavy image/audio lessons may trigger the size‑limit notice.
- The recipient experience is: open link → read-only player → optionally tap "Save to my library" to import.
- No changes to existing lessons; new lessons generated after this ADR carry the compressed format.

## Acceptance Criteria
- [ ] ADR markdown file created at `docs/adr/0041-share-lesson-link-pako.md`
- [ ] Decision documented matches grill Q7‑Q9 outcomes
- [ ] Accepted by the project maintainer
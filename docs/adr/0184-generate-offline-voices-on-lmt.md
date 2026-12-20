# 0184 — Generate offline voices on LMT

Status: accepted

Tamu Bot issues a KwanTalk connection link through /edge-voice, following /kwankii. The device stays linked until revoked. Voice access has its own scope.

Once linked, LMT is the default generated voice source for English and Vietnamese. Cloudflare remains optional and browser voices are the final fallback. Original recordings take priority. This applies to imported, recorded, shared and Kwankii lessons. The initial voices are en-US-AriaNeural and vi-VN-HoaiMyNeural. Voice selection can come later.

## Download behavior

- Opening a lesson prefetches missing audio for its first three sentence pairs.
- Download from the library or lesson saves the full lesson for offline playback.
- Explicit downloads survive automatic cache cleanup. Interrupted downloads resume from saved clips.

## Generation and privacy

A dedicated LangGraph on LMT reuses the video pipeline’s Edge TTS approach. It validates input, checks the cache, generates missing clips, verifies audio, saves it and returns it. Failed clips retry independently.

Public lesson clips can be reused across users. Private lesson clips stay scoped to their owner. Linking must disclose that prefetch sends eligible private sentence text to LMT and Microsoft Edge TTS.

This adds a hosted voice source alongside the personal Worker described in ADR 0169.

## Playback and downloads

- Lesson cards show progress and offer Pause, Resume and Retry.
- Playback can start during download. Prioritize the current sentence, then upcoming sentences.
- When LMT is unavailable, play saved audio, then try available fallback voices.
- Settings shows audio size per lesson. Removing downloads preserves lesson content.

## Devices and server load

- Link each device separately. Tamu Bot can revoke individual devices.
- LMT queues requests and limits concurrent generation across users.
- Combine matching pending requests within the same cache privacy scope.

## Updates, access and monitoring

- Reuse audio by language, voice and text. Regenerate only edited sentences.
- Validate each neural MP3 before saving it.
- Exchange each single-use link within ten minutes. Device access lasts until revoked.
- Queue multiple selected library lessons together.
- Offer Wi-Fi-only full downloads. Keep the three-pair preview.
- Track duration, hits, failures and retries in Prefect. Keep private text out of logs.

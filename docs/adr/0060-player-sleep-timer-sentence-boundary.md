# 0060 — Sleep timer in the playback settings sheet, stopping at sentence boundaries

Status: accepted (2026-12-09)

Amends: ADR 0050 (media-standard transport), ADR 0054 (auto-loop)

Context: A cross-platform end-user walk (2026-12-09) flagged the player against
YouTube/Spotify habits: no sleep timer, so falling-asleep listening plays to the
end of the lesson (or the loop repeats forever). The same walk asked for ±10s
seek; that is deliberately NOT built (see Decision).

Decision:

- The playback settings sheet (`player.settings` in `app-chrome.tsx`) gains a
  sleep-timer radiogroup: Tắt / 5 phút / 10 phút / 20 phút / Cuối câu này
  (`SleepTimerOption` in `providers.tsx`). "Cuối câu này" is the compact
  equivalent of Spotify's "end of track": the atomic spoken unit here is a
  sentence, not a lesson-length audio track, so it parks the deadline at now
  and stops after the current sentence's cycle (including its self-grade).
- Expiry is only ever honoured at a sentence boundary in `playPairs`: after a
  pair's listen→speak→reveal cycle and self-grade finish, before advancing.
  A timed preset therefore stops at the first boundary at/after its deadline;
  it never cuts a sentence mid-utterance. Auto-loop also yields to an expired
  timer instead of repeating. On expiry the timer clears itself, playback
  stops, and a notice (`player.sleepStopped`) says so.
- While armed, the stage shows a status row (`sleep-status`): remaining
  `m:ss` for timed presets, "dừng sau câu này" for the sentence-end preset,
  plus a "Tắt hẹn giờ" chip that cancels immediately without stopping playback.
  The cancel chip uses the existing `.chip` token (≥48px via `--kt-touch-min`).
- The mini player gets NO new sleep-timer button: it already wraps at the
  390px token floor with 8 buttons (ADR 0050/0057), and a timer set on the
  stage keeps running (and stops playback) while collapsed; its effect is
  visible when the stage is reopened. Adding a ninth mini control was judged
  more costly than the glance value.
- Timer state is playback-local and never persisted: `stopPlayback`, natural
  lesson end, and expiry all clear it. The deadline counts from when the
  preset is chosen, even if playback starts a moment later.
- ±10 seconds seek is NOT implemented: playback is browser TTS with no real
  time axis (no seekable media element for the lesson), so a 10-second offset
  has no meaning. The existing sentence steppers (⏮/⏭), replay-sentence, and
  the sentence seek slider are the substitute, already on stage and mini.

Consequences: learners can fall asleep to a bounded session that always ends
cleanly at a sentence boundary; no new persisted settings, no mini-player
crowding, no fake seek that would jump an unpredictable amount of speech.

# ADR 0062: Sleep-timer preset chip on the player stage

Date: 2026-12-09
Status: accepted

## Context

The sleep timer (ADR 0060, PR71) stops playback at a sentence boundary, but its
presets were only reachable inside the playback-settings sheet on the stage.
Users habituated to Spotify look for the sleep timer on the playing screen
itself and would conclude it does not exist.

## Decision

- A compact chip sits on the stage transport beside the speed and auto-loop
  chips in every stage state (idle, playing, reveal-grade). Its visible text
  names the current preset: `Hẹn giờ: Tắt / 5 phút / 10 phút / 20 phút / Cuối câu này`
  (`player.sleepChip` + the existing preset labels, vi/en).
- Tapping the chip opens the same preset list as the settings sheet (shared
  `sleepOptions`); choosing applies immediately via the existing
  `setSleepTimer` and closes. Esc or an outside tap closes without changing
  anything. Picker/backdrop reuse the rate-picker tokens (`--kt-touch-min`
  ≥48px), so the row wraps within 390px.
- The settings-sheet control stays as a second copy (established pattern for
  speed/pause, ADR 0051/0050) and reads from the same `sleepOptions`.
- The armed countdown status (ADR 0061) is unchanged.
- The mini player gets **no** sleep control: it stays minimal per ADR 0038 and
  ADR 0059 (it already wraps to the 390px floor). This is intentional, recorded
  here, and flagged for accessibility discoverability: the stage chip carries
  full visible text (not icon-only), `aria-haspopup`/`aria-expanded`, and an
  accessible name stating the current preset, while the mini's omission is
  documented in `MiniPlayer`.

## Consequences

Mechanism is untouched: expiry is still checked only at sentence boundaries in
`providers.tsx` (ADR 0060). The e2e sleep test now also drives the stage chip
and asserts its label/≥48px target, because the chip is the primary entry point.

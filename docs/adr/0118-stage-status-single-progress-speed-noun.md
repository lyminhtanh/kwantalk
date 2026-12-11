# 0115 — Stage status reads as a sentence; one progress counter; speed chip names its noun

Date: 2026-12-11
Status: Accepted

## Context

Detail-surface audit (C-detail items 4–7): the playing status was pale
grey "Nghe…" text; the sentence counter appeared twice (header heading
and seek-bar end label) above a thin seek track; the stage speed chip
showed a bare adjective "Vừa · 1×"; the self-grade hint wrapped awkwardly
and repeated "Chưa ổn" after the visible grade buttons already say it.

## Decision

1. Playing status is a bold, high-contrast line (`--ink`, body size,
   weight 700 via `.stage-status`): vi "Đang phát — Câu {n}/{total}",
   en "Playing — Sentence {n}/{total}" (`player.playingNow`), announced
   with `role="status"`. The waveform stays decorative.
2. The seek bar keeps a single visible counter — the header heading.
   The end-of-track visible label is removed; the range input keeps
   `aria-valuetext` with the counter for assistive tech. The track gets
   an explicit token-derived height (`--kt-touch-min / 4`).
3. The stage/picker speed label leads with its noun:
   "Tốc độ: Vừa · 1×" (`player.rateSpeedWord` + × value). The mini
   chip's shorter "Tốc độ: Vừa" (ADR 0061) is unchanged.
4. The self-grade hint is two short sentences naming both equivalent
   ways (tap "Tôi tự chấm" / hold ~half a second) and no longer repeats
   the grade-button words, which are already visible below it.

Only text/labels/speed wording and token-based CSS changed; transport
layout and player chrome were left untouched.

# 0060 — Full loop wording, named mini speed, early hold hint, explicit self-grade line

Status: accepted (2026-12-09)

Amends: ADR 0057 (labelled loop toggle), ADR 0059 (stage speed picker; mini tap-cycle), ADR 0056 (hold hint + mic-failure wording)

Context: A novice end-user walk (2026-12-09, points 1–4) found four wording/gesture gaps:

1. The visible loop word was still the short "Tự lặp" — looping what, the
   sentence or the lesson, stayed ambiguous.
2. The mini speed chip showed only "Vừa · 1×" with no visible verb, while the
   stage chip is hold-to-pick (ADR 0059) — the same control behaved two ways
   with nothing on the mini saying a tap changes the speed.
3. The hold-to-self-grade hint only appeared in the reveal phase, so a new
   user who had not reached reveal yet never saw the gesture exists.
4. The practice mic-failure toast said the round "switches to self-grading"
   without stating the concrete action (tap Ổn / Chưa ổn). The player's
   `player.micErrorHint` already says exactly that ("Bạn tự bấm Ổn nếu thấy
   mình nói đúng, bấm Chưa ổn nếu chưa đúng"), so no duplicate sentence was
   added there.

Decision:

- Loop toggle visible words are now the full form on both stage and mini:
  off = "Tự lặp câu này" (`player.loopVisibleOff`), on = "Đang lặp câu này"
  (`player.loopVisibleOn`); the English visible forms are "Loop this
  sentence" / "Looping this sentence". The accessible name stays
  `player.loopSentence` and `aria-pressed` is unchanged (ADR 0057).
  `player-mini.spec.ts` re-measures the 390px fit with the longer words —
  the mini wraps, so this holds without shrinking the ≥48px token targets.
- Mini speed keeps tap-cycle (ADR 0059: no picker on the mini — its 390px
  row already carries the seek, transport, replay, loop, rate and close
  controls at ≥48px, and anchoring a picker would crowd/overflow that
  width; the stage keeps hold-to-pick). To remove the ambiguity, the mini
  chip's visible text is now "Tốc độ: Vừa" (`player.rateSpeedWord` with the
  plain rate word) instead of only "Vừa · 1×"; the × value stays in the
  accessible name and `title` (`player.rateLabel`). The stage chip keeps
  its ADR 0052 "Vừa · 1×" label and hold picker unchanged.
- A short early hold hint (`player.holdHintEarly`: "Giữ tay lên câu khoảng
  nửa giây để dừng đếm và tự bấm Ổn hoặc Chưa ổn.") now shows from the
  listen and speak phases (`hold-hint-early`, `.hint` token styling, body
  font token), before reveal. The reveal-phase long hint (ADR 0056,
  `player.holdHint`) is unchanged.
- Practice mic-failure toast gains exactly one sentence:
  "Bạn tự bấm Ổn hoặc Chưa ổn ở dưới." appended to
  `practice.micFailSwitch`. The player block is untouched because
  `player.micErrorHint` already carries the equivalent instruction.

Consequences: every loop/speed control now names its object and action in
visible words on both surfaces, the hold gesture is discoverable before
reveal, and the self-grade action is spelled out wherever the mic fails —
with no playback, rate-cycle, or grading behaviour change.

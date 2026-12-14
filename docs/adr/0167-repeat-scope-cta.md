# 0167 — Repeat CTA gains a scope: this sentence or the whole lesson

Status: proposed (2026-12-14, PO/grill session, ADR only — no feature code)

> **Numbering collision risk:** this base tops out at ADR 0166
> (`0166-video-v2-youtube-169-subtitle-outside-app.md`), so this ADR takes
> 0167 = max+1 on `feat/po-repeat-scope`. Other parallel sessions have
> reported taking 0166/0167 on their branches; if 0167 is already claimed
> at merge time, renumber this file (title and cross-references) to the
> next free number — the content is independent of the number.
>
> **Sequencing dependency (explicit):** branch `fix/repeat-respeak-grade`
> (not merged) fixes repeat re-speak grading in `providers.tsx`
> (per-cycle tally/grade). This ADR does **not** depend on its code and
> must not cherry-pick from it; the whole-lesson loop implementation
> (batch B2 below) must be sequenced **after** that fix merges, so the
> loop-scope engine builds on the corrected grade-per-cycle semantics
> instead of reintroducing double-counting.

Amends: ADR 0052 (one-touch replay of the current sentence),
ADR 0054 (auto-loop toggle, scope = current sentence),
ADR 0057/0065 (visible loop word; mini-player loop chip)

## PO statement (verbatim intent)

> "P.O về tính năng lặp lại cả bài học. Nhưng tái sử dụng cái CTA Repeat.
> Nghĩa là khi chọn repeat thì có thể chọn repeat một câu hoặc là repeat
> cả bài."

= A repeat-whole-lesson feature that **reuses the existing Repeat CTA**:
choosing Repeat lets the learner pick repeat-one-sentence **or**
repeat-whole-lesson.

## Code inspected (this base, `feat/po-repeat-scope`)

- **Two existing Repeat-family controls, not one** (`src/app/app-chrome.tsx`):
  - `:246-248` `replaySentenceButton` — icon-only ↻ (`stage-replay-sentence`),
    momentary one-touch re-speak of the current pair via `replayCurrent()`
    (`src/app/providers.tsx:871`, cancels speech/audio and re-speaks at the
    current rate/mode without moving the index); when stopped it plays just
    this pair via `playOne`. ADR 0052.
  - `:255-260` `loopSentenceButton` — labelled chip (`stage-loop-sentence`,
    `aria-pressed={loopCurrent}`, visible word "Lặp câu này (bấm lại để
    dừng)" / "Đang lặp", `.loop-active-hint` while on). This is the
    **auto-repeat toggle** (ADR 0054/0057). A matching chip exists on the
    mini player (`:594`, `mini-loop-sentence`, shorter word "Tự lặp").
  The PO's "CTA Repeat" is read as this auto-repeat (loop) chip family —
  the momentary replay button has no on/off state to attach a scope to.
- **Loop engine** (`providers.tsx:1033-1129`): `playPairs` iterates `items`;
  per item an inner `for(;;)` cycle (`:1038`) re-runs the whole
  listen→speak step list when `loopRef.current && !sleepExpired()`
  (`:1127`). The self-grade block (`:1130+`) runs **once, after the loop
  exits**. Loop state: `loopCurrent` state + `loopRef` mirror
  (`:175` area), **never persisted**, cleared in `goTo` (`:1264-1265`) and
  `stopPlayback` (`:890-891`). Setting it lives in `setLoopCurrent`.
- **Sleep timer interplay:** `sleepExpired()` already gates the loop
  re-cycle (`:1127`); at each sentence boundary the engine checks expiry
  and stops everything with a notice (`:1199-1211`, ADR 0060). Sleep
  pickers exist on stage and mini (`app-chrome.tsx:266-287,596+`).
- **Sessions:** `PlaySession` (`providers.tsx:54`) with
  `kind: "lesson" | "difficult" | "pair" | "practice"`, items are
  `{lessonId, pairId, index}` refs. `playPairs` (`:992`) snapshots the
  session at `:1007`. Lesson sessions play all pairs (`playLesson`,
  `:1240-1252`, resumes from `currentIndex`); difficult/review/practice
  sessions play a **subset list**. `goTo` already navigates non-lesson
  sessions by session position (ADR 0160, `:1266-1272`).
- **Grade/tally flow:** auto-score tally increments inside the speak step
  (`:1110-1117`, only for kind `"lesson"` reset at `:1011`); self-grade
  counts (`gradeCounts`) accumulate **after** the loop exits (`:1186-1197`),
  then `playEnded` summary is set at `:1226`. This is exactly the surface
  the in-flight `fix/repeat-respeak-grade` branch touches — see the
  sequencing note at the top.
- **Existing popover pattern to reuse:** sleep/rate chips on the stage
  (`app-chrome.tsx:273-304`) — chip with `aria-haspopup`/`aria-expanded`,
  backdrop button to close, token-styled `.rate-picker` panel, options as
  chips with `aria-pressed`. The repeat-scope menu must reuse this
  pattern and the design tokens (no hard-coded px/hex), ≥48px targets.
- **Persistence pattern:** playback settings persist via one
  `SETTINGS_KEY` localStorage blob (`providers.tsx:306,387`:
  `pauseScale, rate, speaking, …`); `loopCurrent` deliberately does
  **not** persist (ADR 0054, playback-local only). Player tour seen-flag:
  `kwankii.playerTourSeen.v1` (`src/lib/guide/flow/player-tour-storage.ts:2`).
- **「Cài đặt phát」 sheet** (`app-chrome.tsx:516` area) carries segmented
  controls (e.g. sleep) — a possible secondary home for the scope choice,
  but the PO asks for the choice **at the Repeat CTA itself**.
- **i18n today:** `player.loopSentence`, `player.loopVisibleOff`,
  `player.loopVisibleOffMini`, `player.loopVisibleOn`, `player.replaySentence`
  (vi+en) in `src/lib/i18n.ts:573-577,1272-1276`. New keys must be added
  vi+en in the same file.

## Grill decisions

Each decision: question, recommendation, and the answer recorded **as PO**
from the user's statement. `DECISION NEEDED` is marked only where the
statement is genuinely silent.

### D1 — Interaction: how does the learner pick a scope?

**Question:** Tap Repeat → small menu with [Lặp lại câu này] [Lặp cả bài]?
Or long-press? Or a segmented control in the settings sheet?

**Recommendation:** Tap opens a small popover menu (the existing
sleep/rate picker pattern, `app-chrome.tsx:273-304`): two ≥48px options —
[Lặp lại câu này] / [Lặp cả bài] — plus, when a loop is already on, a
visible "Tắt lặp" (stop) affordance. Long-press is rejected: undiscoverable
for novices and conflicts with the repo's one-touch rule (ADR 0070: "tap
only …; no hold gesture"). A settings-sheet-only control is rejected: the
PO explicitly wants the choice at the Repeat CTA. When the loop is off,
tapping the chip opens the menu (no scope is applied until a choice is
made); when on, tapping still opens the menu so the learner can switch
scope or stop — Esc/outside-tap closes without changes (same semantics
as the sleep picker).

**PO answer (from statement):** "khi chọn repeat thì có thể chọn repeat
một câu hoặc là repeat cả bài" — choosing Repeat presents the choice
between repeat-one-sentence and repeat-whole-lesson. A tap-to-open menu
at the existing CTA is the direct reading. ✅ Decided.

### D2 — Whole-lesson loop semantics

**Question:** Does "lặp cả bài" restart from sentence 1 immediately and
loop the whole lesson continuously (scope=lesson analogue of
loop-sentence)? When does it stop? Is there a grade summary per pass?

**Recommendation:** Scope-level loops behave exactly like the ADR 0054
sentence loop at the outer level: the current pass finishes, then the
**whole session list restarts from its first item** (for a lesson session
started mid-lesson, from the session's first item — i.e. the current
`items` slice — not from pair 0; see D3) and repeats until stopped.
Stop conditions mirror ADR 0054 plus the existing engine stops:

- learner taps Repeat → menu → [Tắt lặp] (off takes effect at the end of
  the current cycle/pass — same rule as the sentence loop today);
- `goTo` / prev-next / seek (clears loop state, `providers.tsx:1264`);
- stop/close (`stopPlayback`, `:890`);
- sleep timer expiry at a sentence/pass boundary (`:1127` gate and the
  `:1199-1211` boundary stop already apply; a whole-lesson loop must not
  outlive the sleep timer).

Per-pass grading: **auto-score tally and self-grade counts are recorded
per pass, but the persisted per-pair grade/score reflects the latest
attempt by end of run** — repeated passes must not inflate counts
(coordinate with `fix/repeat-respeak-grade`: latest attempt wins per
sentence per pass; the end-of-run summary shows the final pass's grades,
not a sum across passes). The `playEnded` summary fires **once, on loop
exit** (or on stop/sleep), not per pass — a per-pass summary modal would
break the loop flow. A per-pass completion is acknowledged only by the
loop restarting (and, optionally, the existing hint line).

**PO answer:** The statement asks for repeat-whole-lesson reusing the
Repeat CTA — i.e. the same auto-repeat behaviour with wider scope.
Continuous looping until turned off is the established ADR 0054 semantic
for "repeat"; grade-inflation and summary timing are implementation
consequences the PO did not state, so they are recorded here as
recommendations tied to the in-flight respeak-grade fix.
⚠️ **DECISION NEEDED (minor):** whether a per-pass end-of-lesson summary
should also appear (non-blocking toast) — default: no, summary only at
loop exit.

### D3 — Scope inside subset sessions (difficult / review / practice)

**Question:** In a difficult/review session, does "lặp cả bài" mean the
whole lesson's pairs or the current session list?

**Recommendation:** **Session-list semantics**: "cả bài" loops the current
`playSession.items` list (the exact list being practiced), labelled
honestly for the context — e.g. menu option text adapts: lesson →
[Lặp cả bài]; difficult/review → [Lặp cả phiên này] / "Loop this
session" (or reuse the session kind's noun). Rationale: jumping from a
difficult-sentences session into the full lesson would silently change
what the learner asked to practice and break the ADR 0160
session-position navigation model. The loop engine already iterates
`items`, so session-scope is also the smaller change.

**PO answer:** The statement says "cả bài" (whole lesson) in the context
of lesson playback; it is silent on subset sessions. Session-list
semantics with a context-adapted label is the recommendation.
⚠️ **DECISION NEEDED (minor):** exact vi+en wording for the subset-session
option ("cả phiên" vs keeping "cả bài" with a sub-label). Default:
context-adapted label as above.

### D4 — Persistence of the scope choice

**Question:** Is the last-chosen scope remembered (default next time)?
Is the on/off loop state itself persisted?

**Recommendation:** Persist the **last-chosen scope** only, in the
existing settings blob (`providers.tsx:306,387` pattern, e.g.
`loopScope?: "sentence" | "list"`), defaulting to `"sentence"` (today's
behaviour). Do **not** persist the loop on/off state — ADR 0054 keeps
auto-loop playback-local, and an auto-starting loop on next open would
surprise. The scope default only affects which option the menu
highlights / what a re-tap resumes; it never starts playback by itself.

**PO answer:** Silent in the statement.
⚠️ **DECISION NEEDED (minor):** persist-last-scope vs always-sentence
default. Default if undecided: persist last scope (matches how
`pauseScale`/`practiceOrder` remember preferences).

### D5 — Naming, icons, i18n, discoverability

**Question:** CTA naming/icons and novice discoverability, including the
player tour (PR #246)?

**Recommendation:**

- Keep the existing loop glyph and chip placement (stage + mini,
  `app-chrome.tsx:257,594`); the chip's visible word stays scope-aware:
  off → "Lặp lại" / "Repeat" opening the menu; on-sentence → current
  "Đang lặp"; on-list → "Đang lặp cả bài" / "Looping whole lesson"
  (new i18n keys, vi+en, `src/lib/i18n.ts`, beside
  `player.loopVisibleOn`).
- Menu options (new keys, vi+en): `player.repeatSentence` "Lặp lại câu
  này" / "Repeat this sentence"; `player.repeatWholeLesson` "Lặp cả
  bài" / "Repeat whole lesson"; `player.repeatStop` "Tắt lặp" /
  "Stop repeating". Icons: loop glyph for sentence, list/whole-lesson
  glyph from the existing icon set for the list option (no new icon
  font; reuse `Icon` names already available).
- Aria: chip keeps `aria-haspopup="menu"`/`aria-expanded` like the sleep
  chip; menu is `role="menu"`/`menuitemradio` with `aria-checked` on the
  active scope; stage and mini pickers are mutually exclusive (opening
  one closes the other — same rule as rate/sleep today).
- Discoverability: extend the player tour (#246) coachmark copy for the
  loop chip to mention the two scopes — one updated step string (vi+en),
  no new step, so existing `kwankii.playerTourSeen.v1` users are not
  re-tour'd (seen-flag semantics unchanged).

**PO answer:** The statement fixes only the two scope names ("repeat
một câu" / "repeat cả bài"), which map directly to the menu labels
above. Icon, aria, and tour details are implementation recommendations.
✅ Decided (labels); tour-copy wording is implementation detail.

## Decision table

| # | Decision | Outcome | Status |
|---|----------|---------|--------|
| D1 | Interaction | Tap Repeat chip → popover menu [Lặp lại câu này] [Lặp cả bài] (+ Tắt lặp when on), reusing sleep/rate picker pattern; no long-press | Decided (PO statement) |
| D2 | Whole-lesson semantics | Loop the session list continuously until toggled off / navigate / stop / sleep expiry; latest attempt wins per sentence; grade summary once at loop exit, not per pass | Decided, except per-pass summary toast ⚠️ minor DECISION NEEDED |
| D3 | Subset sessions | "Cả bài" = current session list in difficult/review/practice, with context-adapted label | Recommended ⚠️ minor DECISION NEEDED (exact wording) |
| D4 | Persistence | Remember last scope in settings blob (default "sentence"); loop on/off never persisted (ADR 0054) | Recommended ⚠️ minor DECISION NEEDED |
| D5 | Naming/i18n/tour | Scope-aware chip word; new vi+en keys; menu aria pattern; player-tour copy update, no re-tour | Decided (labels from PO words) |

## Implementation batches (next sessions — NOT in this PR)

- **B1 — Menu UI:** extend `loopSentenceButton` (stage + mini,
  `app-chrome.tsx:255-260,594`) into a popover scope picker reusing the
  sleep/rate picker pattern; new i18n keys vi+en; `aria-haspopup`/`menu`
  semantics; design tokens only; mutual exclusion with rate/sleep
  pickers; e2e locators for both scopes.
- **B2 — Loop-scope engine:** generalize the loop in `playPairs`
  (`providers.tsx:1038,1127`) from per-item cycle to scope =
  `"sentence" | "list"`; list-scope restarts `items` from its first
  element; stop conditions as D2; **sequenced after
  `fix/repeat-respeak-grade` merges** (per-cycle tally/grade fix) —
  latest-attempt-wins grading, no count inflation across passes,
  summary once at exit.
- **B3 — Session semantics:** wire scope to `playSession`
  (`providers.tsx:54,1007`); difficult/review/practice loop the session
  list; context-adapted menu label (D3); `goTo` clears scope state
  alongside `loopRef` (ADR 0160 session navigation preserved).
- **B4 — Persistence + tour + tests:** persist last scope in the
  settings blob (D4); player-tour copy update (D5); unit/e2e coverage —
  menu open/close, both scopes loop and stop, sleep-timer stop,
  subset-session scope, grade tally not inflated across passes, mini
  parity.

## Consequences

- One CTA, two scopes: the PO's "reuse the Repeat CTA" is honoured —
  no new transport button, no transport crowding at 390px (mini keeps a
  single chip).
- The sentence loop (ADR 0054) is unchanged in behaviour when scope =
  sentence; this ADR only widens the loop's outer boundary.
- Grading correctness across passes is explicitly delegated to the
  sequencing with `fix/repeat-respeak-grade`; implementing B2 before
  that fix merges risks reintroducing the double-count it removes.
- Three minor DECISION NEEDED items (D2 per-pass toast, D3 subset
  wording, D4 persistence) have safe defaults recorded above; none
  blocks B1.

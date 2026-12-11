# ADR 0111: Self-grade hold affordance is visible on the sentence; reveal hint shortened

Audit C Cao (verified on main a8be0b3): the tap button `Tôi tự chấm` (ADR 0086, PR #132) exists in the reveal transport and the 500ms hold exists (`beginHold`/`holdGrade`), but the hold itself was explainable only from the hint paragraph — the holdable sentence had no visible affordance, the held state was only the countdown ring's `aria-label`, and the tap button was an unemphasised `.btn` among transport icons. A first-time user had to read a long hint to discover both ways.

Decision (clarity only; tap path, hold timing, grading and ring behaviour unchanged):
1. Reveal hint: PR #180 (merged first) already shortened `player.holdHint`/`player.holdHintMouse` (vi `Chạm “Tôi tự chấm” để tự chấm. Hoặc giữ câu khoảng nửa giây.`, en `Tap “Grade myself” to grade yourself. Or press and hold the sentence for about half a second.`); this PR keeps #180 wording verbatim and adds only the visible chip/held affordances below. Both ways still named, per ADR 0099.
2. Visible hold affordance in reveal (not yet held): the sentence gets `.holdable-reveal` (token dashed outline) and a `hold-chip` (`player.holdChip`: vi `Giữ ~½ giây`, en `Hold ~½s`) on the sentence itself — tokens only (`--line-strong`, `--kt-*`, `--chip`), no hardcoded colours/values.
3. Reveal phase keeps the explicit labelled tap button `data-testid="self-grade-tap"` (`player.selfGrade`), now `btn primary` so it reads as the main action beside replay; it disappears once held, as before.
4. Held state is visible text, not ring-aria only: `grade-held` shows the existing `player.gradeHeld` string under the paused ring; the chip hides once held.

Tests: `e2e/player-mini.spec.ts` asserts the shortened hints (mouse + coarse contexts), the visible `hold-chip` before holding, its removal and the visible `grade-held` text after both the tap-button path and the 500ms hold path; existing tap/hold grading behaviour unchanged.

# ADR 0099: No hold instruction before reveal; reveal hint names both self-grade ways

PO S05 found the early hold hint (`hold-hint-early`, shown in listen/speak) tells first-time users to press-and-hold a sentence that is not yet shown and grade buttons (Ổn/Chưa ổn) that do not exist yet — holding empty space reads as the app being broken. The reveal hint named only the hold, never the easier tap button added in ADR 0086.

Decision (minimal, wording/rendering only; `beginHold`/`holdGrade`/500ms and the `Tôi tự chấm` button are unchanged):
1. Remove `hold-hint-early` from listen and speak phases entirely (simplest correct option; no replacement sentence, no layout placeholder). Delete the now-unused `player.holdHintEarly`/`player.holdHintEarlyMouse` i18n keys (vi+en) and the `.hold-hint-early` CSS rule. The reveal hint (ADR 0074 pointer-aware fine/coarse variants) is the single instruction point, shown exactly when the sentence and grade buttons exist.
2. Reveal hint (`player.holdHint`/`player.holdHintMouse`, vi+en) now names both equivalent ways: vi "Chạm Tôi tự chấm, hoặc giữ tay lên câu khoảng nửa giây, để tự bấm Ổn hoặc Chưa ổn" (mouse: "nhấn giữ chuột"); en "Tap Grade myself, or press and hold the sentence for about half a second, to grade yourself with Got it or Not yet" (mouse: "Click Grade myself, or press and hold the mouse…").
3. Playwright (`e2e/player-mini.spec.ts`, `e2e/prompt-text.spec.ts`) asserts the new reveal strings in both pointer contexts and asserts `hold-hint-early` has count 0 before reveal, with the ADR reason inline.

Verified with lint, typecheck, unit, worker, perf budget, and Playwright player/prompt-text specs.

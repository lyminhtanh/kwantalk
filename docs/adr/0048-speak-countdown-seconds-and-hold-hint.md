# Speak countdown shows remaining seconds; hold hint at body size near the grade ring

PO feedback (first-use walkthrough, player screen): the countdown ring alone did not tell a new older learner how many seconds remained before they had to speak, and the "hold to pause counting" hint was caption-sized text buried after the self-grade buttons.

Decision: during the speak phase (`app-chrome.tsx`), render the remaining seconds inside the ring — "Còn {n} giây" / "{n} seconds left" (`player.secondsLeft`), ticking down from `pauseMsCurrent` on a 200ms interval aligned to the ring animation that starts at the same mount. The number uses the new `BRAND_FONT.countdown` token (40px, rendered as `--kt-font-countdown` by `scripts/sync-brand.mjs`) so the floor lives with the other elder text tokens (ADR 0045), not as a per-screen literal.

The hold hint (reveal phase, where long-press on the practice line pauses the grade countdown via `holdGrade`) moves to directly under the grade ring, above the replay/self-grade controls, and `.hold-hint` rises from the caption token (14px) to the body token (16px, `--kt-font-body`). Behaviour is unchanged: long-press still pauses counting, self-grading and "Hiện chữ" are untouched, and touch targets stay ≥48px.

Verified at 390px width with lint, typecheck, unit, worker and Playwright (`e2e/prompt-text.spec.ts` now asserts the seconds label during the speak phase).

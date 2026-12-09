# Light primary-button contrast, green text, and Library hover backgrounds

Audit of `origin/main` (205411d) measured from the real hex tokens found three light/contrast failures, fixed here through tokens only — no hardcoded colours, and QR white/black, pastel brand logo/swatches, and WCAG-exempt disabled opacity are deliberately untouched.

1. **Light `--green` → `#0F766E`** in `src/lib/brand.ts` (equal to light `primaryInk`), regenerated into `src/lib/brand-tokens.css` by `scripts/sync-brand.mjs`. Dark/contrast primaries unchanged. Primary button (`--on-green` on `--green`, 16px/600 text) in light goes 3.42:1 → 5.47:1 (≥4.5:1, WCAG 1.4.3); dark stays 11.06:1, contrast 5.47:1.
2. **Text that used `--green` → `--primary-ink`** in `src/app/globals.css`: `.cover` (was 2.97:1 on chip → 4.75:1), `.link-btn` (3.16:1 on bg → 5.06:1), `.speaking-level.correct` and `.speaking-words .ok` (3.16–3.42:1 → 5.06:1 on bg). Decorative/large uses of `--green` (progress bars, `.practice-answer` 20px bold, `.about-wordmark span` 30px) stay — they already meet the 3:1 large-text/UI threshold.
3. **Library hover `.lib-play:hover` / `.lib-clear:hover`: `background: var(--line)` → `var(--chip)`**. In the contrast theme `--line` is `#000000` and link text `--ink` is also `#000000`, so hover was black-on-black at 1.00:1; now ink-on-chip is 19.08:1 (light 17.10:1, dark 14.02:1).
4. **`.lib-search::placeholder` drops `opacity: 0.75`** — in light the placeholder's effective alpha (.62 × .75) measured 3.28:1; at full muted alpha it is 5.57:1 on surface.

Verified by recomputing WCAG ratios from the token hexes above and by checking rendered colours at 390px in all three themes with lint, typecheck, unit, worker and the touched Playwright specs.

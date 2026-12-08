# Brand tokens gain three theme-invariant sizes, and the Library round-two chrome reads them

ADR 0032's round-two chrome took its colours from the existing brand tokens but wrote its floors as literals in `globals.css` (48px touch targets, 16px essential text, a 6px mini progress bar). The PO supplement now fixes those floors as tokens owned by the same single source as the colours: `--kt-size-touch-min: 48px`, `--kt-size-text-essential: 16px` and `--kt-size-mini-progress: 4px` join `BRAND_SIZES` in `src/lib/brand.ts`, rendered into the theme-invariant `:root` block of `src/lib/brand-tokens.css` by `scripts/sync-brand.mjs` alongside the radii. The generated file is never edited by hand.

## Portable core

- A colour, radius, shadow or now a floor size in a component must trace to a variable generated from `src/lib/brand.ts`; a one-off literal visual value in a component or page stylesheet violates ADR 0025's one-token-source rule as extended here. Token values are set by the PO/product decision, not invented per screen.
- The three sizes do not vary by theme: they sit next to the radii in `:root` only, so light, dark and contrast share them exactly as they share `--kt-radius-*`.

## Platform adapters

- In this stack the mapping is: `BRAND_SIZES` in `src/lib/brand.ts` → the sync script's `:root` extras → `var(--kt-size-*)` in `globals.css`. The round-two call sites read: settings gear `min-width/min-height: var(--kt-size-touch-min)` with `border-radius: var(--kt-radius-pill)` over `--surface`/`--line`/`--ink`; source pill `--chip`/`--line`/`--ink`/`var(--kt-radius-pill)` at `var(--kt-size-text-essential)`; mini progress track `--chip`, fill `--green`, height `var(--kt-size-mini-progress)`, sentence text `var(--kt-size-text-essential)`; Library tabs inactive `--muted`, active `--chip` background with `--ink` bold text, labels `var(--kt-size-text-essential)`, tab height `var(--kt-size-touch-min)`. The "+ Thêm bài" button keeps its existing tokens unchanged, the filter chevron inherits `--ink`, and PO-M6 adds no token.

## Supersession

- ADR 0032 is superseded in one sentence: "This pass uses existing tokens … and adds no colour token" still holds for colours, but sizes are no longer literals — the mini progress height in particular changes from the implemented 6px to the PO-fixed `--kt-size-mini-progress` at 4px. Every other sentence of ADR 0032 (one add exit, folded filter with chevron, source pill rule, tab-bar rule, topbar supersession) stands unchanged.
- ADR 0025 (one token source) and ADR 0029 are not superseded; this ADR follows them by moving the last literals of the round-two chrome into the token source.

## Consequences

- Raising a floor later is now a one-line `brand.ts` change plus regen, picked up by every mapped call site and checked by the worker gate's `--check` sync verification.
- The thinner 4px mini bar is the mandated value; if it proves too subtle at arm's length the fix is to change the token, not a screen-local override.

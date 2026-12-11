# ADR 0117: Text-link touch targets, 16px selects, and re-verified tabbar safe-area

Status: accepted

## Context

Audit B (mobile, Apple HIG) reported three issues on kwantalk.pages.dev at 360x740 and 390x844:

1. Text links ("Xem tất cả bài học" at 24px and "Tạo bài đầu tiên" at 20px tall) are below the 44pt minimum tap target.
2. The library sort select ("Thứ tự đã lưu") renders at 14px (`--kt-font-caption`), so iOS Safari auto-zooms on focus; form controls need >=16px (`--kt-font-input`).
3. The tabbar was flagged for not adding `env(safe-area-inset-bottom)`.

Inspection confirmed issue 3 was already fixed by ADR 0109: `.tabbar` declares `padding-bottom: calc(8px + env(safe-area-inset-bottom))` and every `.tab` meets the 48px touch token, with e2e coverage in `e2e/mobile-tabbar.spec.ts`. This ADR records the re-verification and fixes issues 1-2 only; card menus, dialogs, and the player are out of scope and untouched.

## Decision

- New `.text-link-touch` utility in `src/app/globals.css`: `display: inline-flex; align-items: center; min-height: var(--kt-touch-min)` (48px token). Applied to the home "view all lessons" link (`data-testid="home-view-all"`) and the "create your first lesson" link (`data-testid="home-create-first"`). Glyph size and color are unchanged; only the hit area grows.
- All selects render at the 16px input token so iOS does not auto-zoom: `.sort-select` and `.lib-sort` move from `--kt-font-caption` to `--kt-font-input`; `.setting-row select` gains `font-size: var(--kt-font-input)` and `min-height: var(--kt-touch-min)`; `.guide-card select` moves from 14px/40px to `--kt-font-input`/`--kt-touch-min`. The base rule `button, input, textarea, select { font: inherit }` now includes `select`.
- Tabbar safe-area (ADR 0109) is re-verified, not changed: `e2e/mobile-tap-targets.spec.ts` asserts the computed bottom padding stays >= 8px at 360x740 and 390x844 (the emulator inset resolves to 0, so the calc term cannot be observed directly).

## Consequences

The section head on home grows by the link's min-height (the `h2` baseline alignment is preserved); the create-first link inside the empty-state card makes that line one touch-row tall. Sort selects are slightly larger text. No visual colors change; everything goes through existing brand tokens.

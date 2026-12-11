# ADR 0102: Mobile tabbar icon geometry, 48px targets, and safe-area inset

Status: accepted

## Context

Audit B Cao/TB reported on `origin/main` (`/home/lmt/workplace/kwantalk-po/mobtab` branch `fix/mobile-tabbar-icons`): the selected mobile tab's icon appeared broken/overlapping its label at 360px and 390px widths, two links were under a 44pt touch target, and the tabbar was flagged for missing `safe-area-inset-bottom` handling.

Inspection showed `.tabbar` already declared `padding-bottom: calc(8px + env(safe-area-inset-bottom))` and `.tab` already used `min-height: var(--kt-touch-min)` (48px). The fragile parts were: `.tab-icon` had no fixed box (its size depended entirely on the inline SVG, so the selected/bold state and the absolutely-positioned due badge could crowd the label), the label span had no explicit class/nowrap/line-height guard, `.tab` used a fixed `min-width: 76px` instead of sharing the viewport width equally, and no e2e test asserted icon/label non-overlap or per-tab target size at 360x740 / 390x844.

## Decision

- `.tab` is `flex: 1 1 0` with `min-width: var(--kt-touch-min)` (48px) and `min-height: var(--kt-touch-min)` (48px), `align-content: center`, `gap: 3px` with 4px vertical padding, so all four tabs share the bar equally at 360px and stay at or above the 48px project touch token.
- `.tab-icon` gets a fixed 24px square grid box (`line-height: 1`); the SVG stays the 20px tab token inside it, leaving room for the ADR 0054 badge without changing tabbar height.
- The label span becomes `.tab-label` with `line-height: 1.2` and `white-space: nowrap`.
- `.tabbar` keeps (and re-states) `padding-bottom: calc(8px + env(safe-area-inset-bottom))` so the home-indicator inset is inside the bar.
- New `e2e/mobile-tabbar.spec.ts` asserts at 360x740 and 390x844: every tab link is >=48px in both dimensions, the selected tab's icon box clears its label box (no overlap), the icon is the 20px token, and the tabbar's computed bottom padding is at least 8px.

## Consequences

Tabbar height is unchanged in the emulator (safe-area inset resolves to 0 there); on notched devices the bar grows by the inset. The fixed icon box removes the icon/label crowding the audit screenshot showed for the selected tab.

# ADR 0113 — Desktop navigation becomes a top header bar at ≥1024px

Audit A (Cao): the mobile bottom tabbar was shown unchanged on a 1440px
desktop viewport, violating platform adaptation.

## Decision

- Below 1024px the navigation is the existing bottom tabbar, unchanged.
- At ≥1024px the same single `<nav class="tabbar">` in `app-chrome.tsx`
  (same four links Học / Lịch ôn / Thư viện / Cài đặt, same `aria-current`,
  same schedule badge, same `data-testid="main-nav"`) is repositioned by
  `globals.css` to a fixed top header bar: brand wordmark
  (`BRAND_NAME` from `brand.ts`, desktop-only span so the tab count stays
  exactly four) followed by the tabs laid out inline (icon + label).
- The existing `.topbar` (Thêm bài link + Drive sync cloud) is pinned into
  the same header band on the right at ≥1024px — one DOM instance, so no
  testid or aria surface is duplicated. On the library route the pre-existing
  rule hiding the topbar add button still applies.
- Mini-player, guide FAB and guide panel drop their tabbar clearance offset
  on desktop (there is no bottom bar to clear).
- Styling uses design tokens only (`--kt-touch-min`, `--kt-touch-primary`,
  `--kt-font-body`, `--surface`, `--line`, `--chip`, `--ink`): no new hex
  values and no new sizes beyond the existing token scale.

Verified with lint, typecheck, unit tests, the perf budget, and the
bottom-nav + viewport-geometry Playwright specs (mobile 390px unchanged,
desktop 1440px header geometry asserted).

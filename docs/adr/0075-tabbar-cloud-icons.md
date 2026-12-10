# ADR 0075: Tabbar and sync-cloud icons join the shared SVG set

Date: 2026-12-10

## Context

The tabbar mixed Unicode glyphs (`⌂` Học, `☰` Thư viện, `⚙` Cài đặt — the gear can render as a colour emoji on some platforms) with one hand-written inline SVG for Lịch (stroke 2), and the Drive sync cloud in the topbar was the `☁` Unicode glyph plus a CSS status dot. Glyph weight and optical size followed the platform font, so the four tabs did not read as one set (icon inventory group 3, following ADR 0073).

## Decision

1. Add `home`, `clock`, `library`, `settings` and `cloud` to the shared `Icon` set (`src/app/icon-set.tsx`, ADR 0073): same 24px grid, stroke 1.8, round caps/joins, `currentColor`. The Lịch clock moves into the set unchanged in shape, now at the common stroke.
2. All four tabs render `Icon size={20}` (the existing tab size token, `BRAND_SIZE.iconMd`) and the sync cloud renders `Icon name="cloud" size={20}` inside the existing `.sync-cloud-icon` span. Tab labels, `aria-current`, the schedule due badge, the sync status dot (PR53), `data-testid="drive-cloud"` and its six-state `aria-label` are unchanged; tabbar layout is unchanged.

## Consequences

- Playwright `bottom-nav` now also asserts every tab icon measures 20px ±1 at a 390px viewport (the same box for all four tabs); `drive-sync` asserts the cloud control contains the shared SVG icon. The old topbar-gear absence check keeps passing (no `⚙` text anywhere).
- Out of scope (later groups): library pair-tools and remaining hand-written local SVGs.

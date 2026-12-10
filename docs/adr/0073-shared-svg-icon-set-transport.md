# ADR 0073: One shared SVG icon set for transport controls and chips

Date: 2026-12-10

## Context

Player transport (stage, mini, FAB) and the loop/sleep chips mixed Unicode glyphs (`▶ ❚❚ ⏮ ⏭ ↻ ✕`), colour emoji (`🔁 🌙`), a `⌄` chevron for closing practice, and `🎙` inside a translated status string. Glyph size and weight followed the platform font, so the same action rendered at different sizes and the emoji broke the brand palette. The practice close also used a different metaphor from the `✕` close used by player, mini and guide.

## Decision

1. Add a shared `Icon` component (`src/app/icon-set.tsx` (named `icon.tsx` is the App Router metadata-file convention and cannot hold a component)) with `name` + `size ∈ {16, 20, 24}` from new `BRAND_SIZE.iconSm/iconMd/iconLg` tokens (`--kt-icon-sm/md/lg`, synced into `brand-tokens.css`). Every icon uses a 24px `viewBox`, stroke 1.8 with round caps/joins, `fill: none` except play/pause which are filled; colour is `currentColor` (no hardcoded colours).
2. Stage + mini transport and the practice close in `app-chrome.tsx`/`practice.tsx` render `Icon` (play, pause, prev, next, replay, close) instead of Unicode glyphs; the practice close changes `⌄` to the same `✕` close icon as player/mini/guide. All `data-testid`, `aria-label`/`aria-pressed`, adjacent visible words and tap behaviour are unchanged.
3. Chip emoji become icons: `🔁` → loop icon, `🌙` → moon icon (16px) in the loop/sleep chips and sleep status/sheet. `🎙` is removed from the `practice.listeningTry` strings (vi/en), keeping the spoken status text.

## Consequences

- Playwright locators that asserted the `✕`/`▶` glyph text now locate by `data-testid`/`aria-label` (same actions); a new assertion measures the mini close icon's bounding box as 24px ±1 at a 390px viewport.
- Out of scope (later groups): tabbar glyphs, library pair-tools, home/library play pills and hand-written local SVGs elsewhere.

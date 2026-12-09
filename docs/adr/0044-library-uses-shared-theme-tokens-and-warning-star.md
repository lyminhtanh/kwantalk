# 0044 — Library uses shared theme tokens; hard-sentence star is `warning`

## Status

Accepted. Supersedes the library-only palette part of ADR 0035 for colour only; sizes/type are unchanged (elder-size round is separate).

## Decision

- Delete the `--lib-*` palette in `globals.css`. `.shell-library` and all library components use the shared theme tokens `bg / surface / chip / ink / muted / line / line-strong`, so light, dark and contrast themes all cover `/my-lessons` without a dark-only remap. `body:has(.shell-library)` uses `var(--bg)` (no repeated hex, no per-theme override).
- Add `warning` to every `BrandPalette` in `src/lib/brand.ts` (light `#8A5E0B`, dark `#F2C14E`, contrast `#7A4D00`), rendered as `--warning` by `scripts/sync-brand.mjs`. The hard-sentence star (`.pair-tools .on`, formerly `#d9a43b`, ~2.25:1) uses `var(--warning)` in all three themes.
- `.save-bar .btn.primary` uses `var(--on-green)` background/border with `var(--ink)` text instead of hard-coded `#ffffff/#0c0a09`, so it follows the theme.

## Consequences

No button/text sizes change in this PR. Library appearance now tracks the global themes (contrast theme previously kept the light library palette).

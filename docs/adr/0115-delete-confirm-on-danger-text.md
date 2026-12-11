# ADR 0115 — Filled danger confirm uses `--on-danger` text token

Status: Accepted

## Context

Audit C-detail finding 2 (2026-12-11, 390px screenshot `03-dialog-xoa.png`): the red
"Xóa bài" confirm button in the in-card delete dialog (`delete-confirm`,
`src/app/my-lessons/page.tsx`) rendered with no visible label. The DOM text was present;
the failure was colour specificity. `.btn.danger` in `src/app/globals.css` sets
`color: var(--danger)` at specificity (0,2,0), which beat the later
`.lib-delete-confirm-yes { color: var(--surface) }` rule at (0,1,0). Result: danger-red
text on a danger-red fill — invisible, and the destructive action could only be inferred
from colour.

## Decision

- Add an `onDanger` token to every `BrandPalette` in `src/lib/brand.ts` (ADR 0025 token
  system; no hardcoded hex in components): `#FFFFFF` on light/contrast, `#111312` on
  dark (whose `--danger` is a light coral). Rendered as `--on-danger` by
  `scripts/sync-brand.mjs` into `brand-tokens.css` alongside `--danger`.
- The filled delete confirm uses it via an explicitly higher-specificity rule so it
  cannot be overridden by the outline `.btn.danger` text colour again:
  `.lib-delete-confirm-actions .btn.danger.lib-delete-confirm-yes { color: var(--on-danger); font-weight: 700; }`
  (background/border stay `var(--danger)`). Outline danger buttons elsewhere (menu
  items, settings) keep red text on chip/surface — unchanged.
- Guard: `src/lib/brand.test.mjs` asserts `onDanger` vs `danger` contrast ≥ 4.5:1
  (WCAG 1.4.3) in all three themes, and that `onDanger` never equals `danger`.

## Consequences

- The confirm label ("Xóa bài" / "Xóa âm thanh") is readable without relying on the red
  fill alone; cancel ("Không xoá", safe default focus per ADR 0101) is unchanged.
- Adding a future filled danger button must use `--on-danger` text and meet the same
  ≥4.5:1 check; changing a theme's `danger` requires re-checking `onDanger`.

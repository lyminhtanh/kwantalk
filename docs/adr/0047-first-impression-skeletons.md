# 0047 — First-impression skeletons instead of an empty flash

Status: accepted

## Context

Home and the library render from the browser-local store, which is only
available after hydration reads and validates IndexedDB. Before that point
Home showed an empty "your lessons" area and then popped content in, and the
library showed its "no lessons yet" empty state even when lessons existed —
a false empty flash whose duration grows with library size (audit items 1–2,
`src/app/page.tsx`, `src/app/my-lessons/page.tsx:456`). Route changes had no
`loading.tsx`, so the previous page stayed on screen with no feedback.

## Decision

- While `!hydrated`, Home reserves the CTA/sample/recent area with skeleton
  cards shaped like the real cards (`data-testid="home-skeleton"`,
  `min-height` via `.skeleton-card`), so hydration replaces placeholders in
  place instead of shifting layout.
- The library checks `hydrated` before showing the empty state; while
  unhydrated it shows skeleton cards (`data-testid="library-skeleton"`).
- Each main route (`/`, `/my-lessons`, `/settings`, `/schedule`) gets a
  `loading.tsx` rendering the shared `SkeletonPage` with `aria-busy="true"`,
  so navigation shows the destination's shape immediately.
- Skeleton surfaces use only design tokens (`var(--surface)`, `var(--chip)`)
  from the generated brand token system — no hardcoded colours.
- The service worker precaches `/schedule` alongside the other pages and
  adds `maskable-512.png` + `apple-touch-icon.png` to `EXTRA`, through the
  existing scope-derived `at()` mapping (audit item 6).

## Consequences

- First impression shows stable placeholders instead of a false empty state;
  CTA arrival time still depends on store hydration (a light index is a
  separate follow-up, audit item 2).
- Offline navigation to `/schedule` now lands in the app shell instead of
  the generic offline page.

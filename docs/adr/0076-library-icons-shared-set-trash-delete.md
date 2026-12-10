# ADR 0076: Library icons move to the shared set at 20px; delete-sentence uses a trash icon

Date: 2026-12-10

## Context

`my-lessons/page.tsx` declared local `IconMic`/`IconText`/`IconSearch`/`IconDots` on a 16px
viewBox with stroke 1.5, and the pair-tools row used raw Unicode glyphs (`▶ ↑ ↓ ×`, plus `🎧`)
sized by a 15px font-size. The tile classifying a lesson as recording vs text carried its
meaning only in a `title` tooltip, which touch users never see. Sentence deletion used `×`,
the same glyph as close/remove-tag, so a destructive sentence action looked like dismissing a
surface.

## Decision

1. All library icons render through the shared `Icon` component (`src/app/icon-set.tsx`,
   ADR 0073: 24px grid, stroke 1.8, round caps/joins, `currentColor`) at `size={20}`:
   mic, text, search, dots join the set alongside up/down, headphones and trash. The local
   icon functions and the `.lib-icon-*` classes are deleted; no raw `▶ ↑ ↓ × 🎧` glyphs
   remain in `my-lessons/page.tsx` (the library play pill and difficult-row play button keep
   their visible/i18n words and `aria-label`s, now with the shared play icon).
2. The lesson tile shows a visible text label under its icon — "Ghi âm"/"Recording" for a
   stored recording, "Văn bản"/"Text" otherwise — reusing the existing
   `card.sourceRecording`/`card.sourceText` strings; the `title` tooltip stays as a supplement.
3. Delete-sentence is a **trash icon at 20px** (chosen over keeping `×` at 20px): deletion is
   destructive, and `×`/`close` already means dismiss/remove-tag on this screen, so one glyph
   must not carry both meanings. The button keeps `aria-label` "delete sentence"; edit,
   listen-to-clip and remove-tag behaviour are unchanged.

## Consequences

- Playwright asserts the pair-tools icon bounding boxes are 20×20px and the tile label is
  visible at a 390px viewport; the older assertion expecting a literal `▶` in the play pill
  now checks the pill's visible word instead.
- Out of scope: tag-remove still uses the shared close icon at 20px inside its existing 48px
  touch target, unchanged in behaviour.

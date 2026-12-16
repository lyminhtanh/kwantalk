# ADR 0177: Render sentence note and per-token notes in player, practice, and import preview

Refines ADR 0146 (free-text sentence `note`) and ADR 0163 (rich sentence
fields). Owner decision 2026-12-16: JSON lesson fields that carry learner
hints must be rendered, not dropped.

## Decision

1. **`pair.note` is rendered.** The short free-text note (ADR 0146) renders
   as a small line under the speaking notes (`PairNote`,
   `data-testid="pair-note"`), only when it has real text.
2. **Per-token notes are rendered.** Each `tokens[]` entry with a non-empty
   `note` renders one small line "word — note" under the sentence
   (`TokenNotes`, `data-testid="token-notes"`), only when at least one such
   token exists.
3. **One shared implementation.** Both render through
   `src/app/sentence-rich.tsx`, wired at every place that already renders
   `SpeakingNotes`/`SentenceVisual`: the player stage, practice, and the
   import preview. Fields are validated at import/load exactly as before;
   rendering adds no new data rules.

## Consequences

- `src/app/sentence-rich.tsx`: new `PairNote` and `TokenNotes` components.
- `src/app/app-chrome.tsx`, `src/app/practice.tsx`, `src/app/import/page.tsx`:
  render the two new components beside `SpeakingNotes`.
- E2E (`e2e/player-edge-r7.spec.ts`): a sentence carrying `note` and a token
  `note` shows both, with their exact text, on the player stage.

Also (owner clarification, same day): the words "Giữ ~½ giây / giữ nửa giây"
are removed from the whole player surface, including the tour copy restored
under ADR 0176. The hold gesture itself is unchanged; only its written
instructions are gone. The now-dead `player.hold*` i18n keys were already
deleted with ADR 0176.

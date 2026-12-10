# 0089 — Mini player sentence prev/next: explicit testids and locked edge behaviour

Amends: ADR 0050 (media-standard mini player). Number chosen above the open PRs #135 (ADR 0087) and #136 (ADR 0088) at the time of writing.

Context: a cross-platform PO round (Spotify/YouTube habits, point 2 of the review) reported the mini player had no previous/next-sentence buttons, only the seek slider — users with busy hands expect to step a sentence right on the mini. Verification against `origin/main@dd6008f` showed the buttons already exist (`src/app/app-chrome.tsx`, `MiniPlayer`): `icon-btn` (≥48px via `--kt-touch-min`), shared `Icon` glyphs `prev`/`next` from `src/app/icon-set.tsx`, `aria-label` from `player.prev`/`player.next` in vi ("Câu trước"/"Câu sau") and en ("Previous sentence"/"Next sentence"), calling the same providers `goTo(index ∓ 1)` as the stage, disabled at the first/last sentence. What was missing was an explicit, stable hook for them and a test locking the last-sentence edge: the stage has `stage-prev`/`stage-next` testids, the mini buttons were reachable only by accessible name, and `player-mini.spec.ts` asserted only the first-sentence disabled state by name.

Decision: keep the existing buttons and layout exactly (no new row, no size change — the 390px wrap measured since ADR 0057/0065 stands); add `data-testid="mini-prev"` / `data-testid="mini-next"` mirroring the stage naming; add a dedicated Playwright test in `e2e/player-mini.spec.ts` walking next to the last sentence (next disabled there, prev enabled, both ≥48px), then prev back, asserting seek value and "n/total" follow — mirroring the stage's bounds.

Consequences: none for learners; the mini stays one wrapped surface. The PO finding is resolved as "present but unlabelled-by-testid" rather than absent — future mini audits should use the testids.

Verified by lint, typecheck, unit, worker, perf budget, and Playwright `e2e/player-mini.spec.ts`.

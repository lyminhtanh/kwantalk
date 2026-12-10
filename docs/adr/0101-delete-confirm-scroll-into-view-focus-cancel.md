# ADR 0101 — Delete confirmation scrolls into view and focuses the safe cancel button

PO S09 point 1 (repeated across sessions): the in-card delete confirmation (ADR 0053, `data-testid="delete-confirm"` in `src/app/my-lessons/page.tsx`, `aria-modal=false`) opens inline in the lesson card. For a lesson far below the fold the user saw nothing change and reported the tap as missed.

## Decision

- Stay inline in the card (no full-screen modal conversion in this change). When the confirmation opens (`confirmDelete` becomes `"lesson"` or `"audio"`), an effect scrolls the confirmation box into view (`scrollIntoView({ block: "center" })`, smooth unless `prefers-reduced-motion`), which scrolls the existing page/list container.
- Focus moves to the safe cancel button ("Không xoá" / `card.cancelDelete`) by default, so a stray Enter or slip lands on cancel, not on the filled danger confirm button.
- This covers both lesson and audio deletion: they share the one `LessonCard` confirmation block and state, so no second site needs the pattern. Checked: `delete-confirm` has a single render site in `src/app/my-lessons/page.tsx`.
- Playwright (`e2e/my-lessons.spec.ts`) opens delete on the last lesson of a long list and asserts the confirmation box is inside the viewport and focus is on the cancel button, with this ADR's reason inline.

Verified with lint, typecheck, unit, worker, perf budget, and the my-lessons Playwright spec.

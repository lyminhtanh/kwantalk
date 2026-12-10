# ADR 0072: Play buttons carry the visible word "Phát" beside the triangle

Date: 2026-12-10

## Context

A first-time phone user (non-tech PO) guessed the green triangle on Home did not mean play with certainty: no word sat next to it, and they feared hitting edit or delete instead. The Library pill already carried a word, but "Học" (Learn) rather than the action it performs.

## Decision

1. Home recent-lesson and sample play fabs (`.play-fab`) gain a visible word under the triangle — `player.play` ("Phát" / "Play") — inside the same `--kt-size-fab` circle via `.play-fab-labelled` (flex column). The fab size token is unchanged, so the card row does not grow taller and cannot push into the mini player. Existing `aria-label`s are kept verbatim; the glyph and word spans are `aria-hidden`.
2. The Library card play pill (`.lib-play`) gains an aria-hidden ▶ beside its word, and `card.playShort` changes from "Học"/"Learn" to "Phát"/"Play" (`player.play` wording). The completed label changes from "Học lại" to "Phát lại" for the same reason ("Play again" in English was already correct); the in-progress "Tiếp tục" label is unchanged.
3. The playing state is untouched: the Library pill still reads "Đang phát" and stops playback on tap; Home fabs keep their play-on-tap behaviour.

## Consequences

- Playwright locators that clicked the Library pill by its old name "Học" now use "Phát" (same reason: the visible label changed, the action did not).
- New assertions measure at 390px: the labelled fab stays within its 72px token box, shows "Phát", and the Library pill does not overlap the ⋯ menu button.

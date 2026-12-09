# 0050 — Library card: tap anywhere to play, rename/edit sentences behind the ⋯ menu

Status: Accepted (2026-12-09, feat/card-tap-play)

## Context

In the Library, tapping a lesson card's title opened an inline text input for
renaming, and the play button was a separate small target. This differs from
the Spotify/YouTube habit the cross-platform PO review flagged (source point
3): tapping a card plays it, and ancillary actions sit behind a ⋯ menu. PR33
already grouped the ⋯ menu (Learn & Listen / Edit & Organize / Share /
Danger) and placed sentence editing behind it, but the always-editable title
still made the whole title row an edit surface.

Home recent cards already play on tap (PR29) and are unchanged.

## Decision

- Tapping anywhere on a library card — tile, title, or meta text — plays the
  lesson exactly like the card's play button. The title is now a play button
  with identical semantics, so one tap target has one behaviour.
- Renaming moves into the ⋯ menu ("Sửa tên bài" / "Rename lesson", in the
  existing Edit & Organize group). Selecting it swaps the title for an
  autofocused input; Enter/Escape/blur returns to the static title.
- Sentence editing stays behind the ⋯ menu ("Sửa câu" / "Edit sentences"),
  unchanged from PR33.
- Nested controls keep their own actions and never trigger playback: play
  button, ⋯ button, tag chips and add-tag, the menu, the sentence editor,
  and the rename input. The card click handler ignores taps originating from
  any of them; while renaming/editing/the menu is open, card taps do not play.
- A card that is currently playing stops playback on tap, mirroring its
  "Đang phát" play button.
- Danger-group items (delete audio/lesson) are unchanged from PR33.
- All styling uses existing design tokens (`--kt-font-body`, `--ink`); no new
  hardcoded colours or sizes.

## Consequences

- One behaviour per tap region: the body plays, controls act, editing lives
  behind ⋯. Users coming from Spotify/YouTube get playback on tap; users who
  misclick no longer land in a rename input.
- E2E (my-lessons) updated: card/title tap plays immediately; rename goes
  through the ⋯ menu item and edits the title input there; assertions that
  read the card label ("Tên bài") now open the menu first. Reason: the title
  input no longer exists until rename is chosen from the menu.

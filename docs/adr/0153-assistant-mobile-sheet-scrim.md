# ADR 0153: Assistant mobile sheet scrim, safe-area, chip row, and send state

## Status

Accepted (2026-12-12, mobile audit 6.5/10).

## Context

The guide assistant sheet is anchored above the bottom navigation, so the strip below it stayed tappable and taps fell through to the page behind. The sheet and input row did not consume `env(safe-area-inset-bottom)` inside their own padding (the desktop bottom override dropped the inset entirely). Chip rows wrapped unevenly at 360px. The send button's enabled ink treatment read as grey/disabled, especially once text was entered.

## Decision

- Render a full-viewport scrim behind the sheet (`color-mix(in srgb, var(--ink) 45%, transparent)`, design-token derived, no new hex). Tapping the scrim closes the assistant; Esc and the close button keep working via the existing dialog focus handling.
- Add `env(safe-area-inset-bottom)` to the sheet's own bottom padding, the input row's bottom padding, and the desktop `.guide-panel` bottom offset (previously dropped there).
- Make `.guide-chips` a single horizontally scrollable row (`flex-wrap: nowrap; overflow-x: auto`, chips `flex:none; white-space:nowrap`) so rows never wrap unevenly at 360px.
- Send button: enabled state uses the primary tokens (`--green` / `--on-green`, matching `.btn.primary`); disabled (empty input) uses `--chip` / `--muted` at full opacity so the two states are unmistakable. Touch size (`--kt-touch-min`, >=48px) and the 16px textarea (iOS zoom guard) are unchanged.

## Consequences

Scrim sits below the sheet (z-index 44 vs 45) and above page chrome, so no tap reaches the bottom navigation while the assistant is open. Chip content and cancel/tool labels are untouched (separate sessions ADR 0151/0152 scope).

## Addendum (2026-12-12, real-device finding)

On a real phone (`kwantalk.pages.dev/settings/`, mobile) swiping with the sheet open scrolled the page behind it and the swipe did not take in the sheet — body scroll chaining. Fix: while the sheet is open, `guide-chat.tsx` pins the body (`position:fixed; top:-scrollY; width:100%`, `overflow:hidden` on body and html — the iOS-safe pattern) and restores the exact previous styles and `scrollY` on close/unmount. `.guide-panel` and `.guide-list` also carry `overscroll-behavior: contain` (list keeps `-webkit-overflow-scrolling: touch`), so the conversation list is the only scroll region and a swipe inside it is consumed there immediately. The e2e suite records `scrollY` before open, asserts the pinned window cannot scroll and the list does scroll under a wheel swipe at 360px, and asserts the background `scrollY` is restored after close.

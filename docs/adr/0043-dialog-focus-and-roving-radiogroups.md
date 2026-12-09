# Dialog focus management and roving radiogroups as shared components

The accessibility audit (WCAG 2.2 AA) found four `role="dialog"` surfaces — the player (`app-chrome.tsx`), the guide panel (`guide-chat.tsx`), the practice sheet (`practice.tsx`), and the PWA install modal (`settings/page.tsx`) — with no focus trap, no Escape-to-close, and no focus return, so keyboard and screen-reader users tabbed through the page behind them. The `role="radio"` groups (theme and language in Settings, playback order and pause length in the player) were plain buttons sharing one tab stop each, contradicting the APG radiogroup model they announced. The library card menu already proved the right pattern (`my-lessons/page.tsx`: Escape closes and focus returns to the opener); this ADR generalises it instead of copying it four more times.

## Decisions

- **`useDialogFocus(active, onClose)`** (`src/app/use-dialog-focus.ts`) is the single hook every dialog uses. On activation it focuses the first focusable element inside the dialog (falling back to the container), wraps Tab/Shift+Tab at the edges, closes on Escape, and on cleanup returns focus to the element that had focus when the dialog opened. Each dialog adds `aria-modal="true"`; the PWA modal, which already had `aria-modal`, gains the trap/Escape and auto-focuses its first focusable element (the Đóng button). Player Escape routes through the same `exit()` as the ✕ button (stop playback, close sheet); practice Escape routes through its existing `close()` (cancel speech, then `onClose`); guide and PWA close their local open state.
- **`SegmentedRadio`** (`src/app/segmented-radio.tsx`) owns the radiogroup contract once: roving tabindex (only the checked option — or the first enabled one when the checked option is disabled, as in player order without Vietnamese — is in the tab order), ArrowLeft/Right/Up/Down move focus and selection together (selection follows focus, per APG), and Home/End jump to the ends. It renders the same `chip` buttons with the same classes in the same containers, so there is no visual change and no design token is touched.
- Adopted at: theme + language (Settings), practice order + pause length (player). The library vault/source pill groups keep their current plain-button behaviour for now; they can adopt `SegmentedRadio` in a follow-up without changing this contract.

## Consequences

- Keyboard behaviour is now uniform across all four dialogs and verifiable in one Playwright spec (`e2e/dialog-focus.spec.ts`: PWA modal Escape + focus return, Tab wrapping inside the modal, arrow-key selection in the theme radiogroup with a single tab stop).
- Rollback is removing the hook/component calls per dialog; no state, storage, or markup semantics beyond `aria-modal` change.

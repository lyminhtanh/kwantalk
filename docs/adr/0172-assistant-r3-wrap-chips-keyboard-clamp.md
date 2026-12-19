# Assistant R3 audit leftovers: wrap chips, clip the list inside the panel, clamp the sheet to the visual viewport

Date: 2026-12-15. Status: accepted.

Supersedes the chip-row part of ADR 0153 (one horizontally scrollable row stays): at 360px a long chip label was clipped at the panel edge with no scroll cue (R3-B N1, R3-A N1). `.guide-chips` now wraps (`flex-wrap: wrap`, chips `max-width: 100%` with normal white-space) so every label is fully inside the panel. Touch devices hide the Enter/Shift+Enter hint (`@media (hover: none), (pointer: coarse)`) — it is meaningless without a hardware keyboard (R3-B R1).

Two panel-geometry fixes (R3-A M3-1/VĐ-9/N4): `.guide-list` gets `min-height: 0` at every width and the panel `overflow: hidden` with head/form/suggestions bar `flex: none`, so a long conversation clips inside the list instead of painting over the input row; the bottom fade gains a matching top fade once scrolled (`guide-list--fade-top`), keeping a scroll affordance at both edges. The fresh/empty panel is `height: auto` at every width (previously desktop only), removing the blank band above the input on mobile too.

Keyboard avoidance (R3-B N3): when the visual viewport shrinks, the sheet is pinned to `visualViewport.offsetTop` with `maxHeight` capped to the visual viewport instead of only lifting `bottom`, and the base panel `max-height` also accounts for the nav stack (`100dvh` minus nav height/gap), so the dialog no longer starts above the viewport (-4/-15px; verified y=0 in the 360×410 simulation).

Pill shrink on scroll (Settings R3-A R3-1): the floating pill covered switch/control clusters at the right edge while scrolling Settings on desktop. Once the page is scrolled past a small threshold the pill drops its text label and becomes an icon-only circle (`guide-fab--shrunk`, `min-width: var(--kt-touch-primary)`); its position, column anchoring and tabbar clearance are unchanged, the label returns at the top of the page, and it never shrinks while the sheet is open (it is the sheet's visible close anchor). The accessible name is untouched (`aria-label` carries it in both states).

Routing fix (R3-C N2): the create-lesson intent branch now forwards a `video`/`language-reactor` source when the typed text names video/audio/subtitles/Language Reactor, so those topics open the card titled for their source instead of the generic text card (the exact-title branch was unreachable behind the intent match). R3-C V1b is unchanged by design: typed "tìm bài cộng đồng" without a Directory still answers with the setup offer, and its "Cài từng bước cùng mình" button really runs the Cloudflare setup flow (`startSetup`), so the card has a working action, not a dead end.

R4 addendum (2026-12-15): the bottom fade of `.guide-list` deepens from `--kt-space-3` to `--kt-space-6` so the half-cut text line no longer bleeds toward the input row (R4-A N3-1); the top fade keeps `--kt-space-3`. The typed community intent without a configured Worker/Directory now starts the setup flow directly (`startSetup`) behind one line naming the reason, instead of stopping at the offer card (R4-C V1b); with a Directory configured the intent still searches for real, and the titled community page path is unchanged.

Button names are unchanged: the pill keeps `aria-label="Thu gọn trợ lý hướng dẫn"` when open and the in-panel close keeps "Đóng trợ lý" (lesson #273).

Verification: lint, typecheck, unit (317/317), e2e guide-opening/guide-behavior/guide-chips/bottom-nav/viewport-geometry, plus screenshots on a bounded dev server (desktop long conversation, mobile 360px chips, keyboard-simulated clamp).

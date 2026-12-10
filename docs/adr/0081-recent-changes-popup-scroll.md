# 0081 — Recent-changes popup list scrolls on phones, Close always visible

Context: A real-user screenshot (2026-12-10, phone build 12:00, pre-ADR 0080) showed the “Thay đổi gần đây” popup with a long list overflowing off-screen: swiping did not scroll the list and “Đóng” was pushed to the bottom edge. PR118 group scroll (ADR 0079) set `.recent-changes-groups { overflow-y:auto }` inside `.modal` (a CSS grid) whose item `min-height` defaults to `auto`, so the groups panel could not shrink below its content height; `.recent-changes-modal { overflow:hidden; max-height:min(80dvh,640px) }` then clipped the overflow instead of scrolling it.

Decision:

1. **Layout:** `.recent-changes-modal` becomes a flex column capped at `min(80dvh, 640px)` with `overflow:hidden`. Title, diagnostics footer and Close are `flex:none`; `.recent-changes-groups` is `flex:1 1 auto; min-height:0` — the shrinkable scroll region.
2. **Touch:** the scroll region gets `overflow-y:auto`, `touch-action: pan-y`, `overscroll-behavior: contain` (background does not scroll-lock loạn / chain) and legacy `-webkit-overflow-scrolling: touch`. No new tokens or colours; existing `80dvh/640px` caps kept.
3. **Scope kept:** grouping by kind and vi/en group labels (ADR 0079) unchanged. Commit titles remain the raw commit subjects (mostly English) — auto-translating them is out of scope; only group headings/localised chrome are translated.
4. **Test:** `settings-gating` adds a 360×640 phone-viewport case asserting, when the list overflows, computed `overflow-y` allows scrolling and `scrollTop` actually moves, `touch-action` includes `pan-y`, and the Close button’s box lies within the viewport. Reason: the pre-fix grid item made the region non-scrollable while looking correct in static screenshots.

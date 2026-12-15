---
name: wireframe
description: Show wireframe for a screen change. Use when user says "wireframe", "show me wireframe", or asks to picture/draw a screen before building it — draw the decided layout, not prose about it.
---

# Wireframe

Draw the screen as one `<mcwidget>`: a phone-frame sketch of the exact
layout the current decisions produce. The picture replaces prose; one
sentence under it, once, naming the state shown.

## Steps

1. **State first.** Name the screen state in the widget title (e.g.
   "Player wireframe — grade state"). If two states matter (before/after,
   held vs running), draw the one the current decision is about; ask or
   show both side by side only when the difference is the point.
2. **Frame.** Outer phone: ~300px wide, `border:2px solid
   var(--border-strong)`, `border-radius:28px`, `background:var(--bg)`,
   `color:var(--text)`. Inside, top to bottom: header row (✕ left,
   counter centre, spacer right), progress bar, main content, secondary
   row, primary actions pinned at the bottom. Everything the real screen
   has, nothing it does not.
3. **Labels only.** Each element carries its real label text ("Trước",
   "Nghe lại", "Ổn", "Còn 5 giây (đã tạm dừng)") — 1–3 words, never a
   sentence inside the frame. Omit removed elements entirely; their
   absence is the decision being shown.
4. **Theme vars only.** `var(--accent)` for the primary action and
   progress fill, `var(--card)`/`var(--card-fg)` for secondary buttons,
   `var(--muted)` for secondary text, `var(--border)` hairlines. Set
   background and text color as a pair on every filled element.
5. **One sentence under the widget** stating what the frame shows and
   what was removed/changed. Completion: widget renders, labels match
   the current build's strings, and the sentence names the state.

## Rules

- Wireframe = layout truth, not a mockup: no photos, no gradients, no
  decoration the real screen lacks.
- If the user then says remove/change an element, redraw the frame in
  the same turn — do not describe the change in prose alone.
- Keep the frame phone-shaped unless the screen is desktop; then use a
  wide rectangle with the same label discipline.

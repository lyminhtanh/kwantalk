# 0064 — Small labels: unit on the Câu khó count, session hold hint on the mini speed chip

Status: accepted (2026-12-09)

Amends: ADR 0063 (mini speed picker: hold picks directly, tap cycles)

Context: A novice end-user walk (2026-12-09, points 2 and 5) found two
recognition gaps. (5) The Library's Câu khó heading showed a bare number —
"Câu khó 5" — which reads as a lesson count, while the schedule tab badge
already says "3 câu". (2) Nothing on the mini player reveals that holding
the speed chip opens the direct picker (ADR 0063); a first-time user taps,
the speed silently cycles, and the hold gesture stays undiscoverable.

Decision:

- The Library Câu khó heading now carries its unit via a new i18n key
  `library.difficultCount` ("{count} câu" / "{count} sentences", both
  locales): "Câu khó · 5 câu". The count itself is unchanged
  (`difficult.length`); only the label gains the unit.
- The mini player shows a caption-token hint, "giữ tay để chọn"
  (`player.rateHoldHint`, vi+en), as a plain flex item immediately before
  the speed chip, styled with existing tokens only (`--muted`,
  `--kt-font-caption`). It is session-only state (`miniRateHintSeen` in
  `MiniPlayer`, no localStorage or other durable store): visible from the
  first mini appearance, dismissed for the rest of the session the first
  time the hold picker opens. A tap-cycle does not dismiss it — only the
  hold it describes does. Speed behaviour is unchanged: tap still cycles,
  hold still opens the picker and suppresses the cycle (ADR 0063).
- The hint is a flex item, so at 390px the mini's flex-wrap absorbs it on
  the wrapped rows. Because a flex item can shrink the title button
  (`flex: 1; min-width: 0`) below its content before wrapping, `.mini-open`
  gains a floor of two touch targets (`calc(var(--kt-touch-min) * 2)`; the
  cover plus truncated title fit inside it) so the row wraps instead of
  crushing the button; the chip keeps its ≥48px target. `player-mini.spec.ts` keeps its
  390px no-overflow / no-FAB-overlap geometry gate with the hint present,
  and `bottom-nav.spec.ts` keeps the mini/FAB/tabbar gate.

Consequences: a novice can tell the difficult count is sentences (not
lessons) and can discover hold-to-pick without being told, while returning
users see no permanent extra label. `my-lessons.spec.ts` asserts the new
heading text; `player-mini.spec.ts` asserts the hint is visible before the
first hold, survives a tap-cycle, and is gone after the first hold-open.

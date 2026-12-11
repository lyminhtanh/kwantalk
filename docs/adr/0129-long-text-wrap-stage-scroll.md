# 0129: Long unspaced words wrap anywhere; stage text scrolls, controls stay pinned

Status: accepted

Audit evidence: an unspaced long word overflowed `.player-body` horizontally
(scrollWidth 916 vs clientWidth 354 at 390px), a ~14-line English sentence
pushed the transport bar and self-grade buttons below the fold, and long words
overflowed recent-lesson cards on Home over the Play button.

Decision:

- Learning text (`stage-en`, `stage-vi`, `stage-prompt`, practice prompt,
  hints) and lesson-card titles wrap with `overflow-wrap: anywhere`, sourced
  from the `--kt-overflow-wrap` brand token (`BRAND_FONT.wrapLong` in
  `src/lib/brand.ts`, rendered by `scripts/sync-brand.mjs`) so no component
  hardcodes the value.
- `.player-body` is the only scroll region on the stage: it scrolls
  vertically inside the `100dvh` stage, never horizontally, and centers
  safely (`justify-content: safe center`) so tall content stays reachable.
- In the reveal phase the transport and self-grade row render in a pinned
  `.reveal-controls` block below the scroll region, so even a very long
  sentence cannot push Ổn/Chưa ổn off-screen.
- Touch targets stay >=48px; no other screen layout changes.

Verified with seeded very long EN/VI sentences and an unspaced long word at
390x844 and 360x740: no horizontal scroll, controls inside the viewport.

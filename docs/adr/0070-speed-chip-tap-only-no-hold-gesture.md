# 0070 — Speed chip: tap only, no hold gesture

Amends: ADR 0059, ADR 0063, ADR 0067 (hold-open kept by 0067)

Context: since ADR 0067 a tap already opens the speed picker directly on both
the stage (`stage-rate`) and the mini (`mini-rate`), with the visible label
leading with the plain word plus the multiplier (`rateLabel`, e.g.
"Chậm · 0.75×"). The remaining hold-to-open path (≈500ms pointer-down timer on
both chips) was redundant — and harmful for slow-handed learners: holding a
touch slightly too long made the picker jump open on its own, reading as an
accidental press.

Decision: remove the hold gesture entirely on both surfaces. The ≈500ms
pointer-down timers and their held/suppress refs (`rateHoldTimer`,
`rateHeldRef`, `miniRateHoldTimer`, `miniRateHeldRef`) are deleted; a normal
tap/click alone toggles the picker. Holding for 600ms does nothing until
release, and the release click opens the picker like any tap — there is no
separate hold action to suppress. Visible labels are unchanged (word +
multiplier on the stage; "Tốc độ: <word>" on the mini, picker options use
`rateLabel`). The unrelated sentence hold (`beginHold`/`holdGrade`, 500ms
press on the sentence to pause grading) is untouched.

Verified with lint, typecheck, unit, worker, and Playwright
(`e2e/player-mini.spec.ts` asserts a 600ms hold does not auto-open on stage
and mini and that tap/release opens; `e2e/prompt-text.spec.ts` tap-open).

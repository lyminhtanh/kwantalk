# 0052 — Speed chip shows a plain word first, × value behind it

Status: accepted (2026-12-09)

Amends: ADR 0051 (stage speed chip on the transport)

Context: a first-time learner walkthrough flagged the speed chip on the
main listening screen and the mini player: a bare `1×` reads as an
unfamiliar number, and the learner feared tapping it would make the voice
run too fast. The underlying levels were already fine — `RATES` in
`src/app/providers.tsx` is `[0.75, 1, 1.25]` and `cycleRate` steps through
them in order.

Decision:

- The visible label on every rate chip (stage transport, settings-sheet
  copy, and mini player `mini-rate`) leads with the plain word for the
  current level and keeps the × value small behind it for
  media-habituated users: `Chậm · 0.75×`, `Vừa · 1×`, `Nhanh · 1.25×`
  (vi) / `Slow · 0.75×`, `Normal · 1×`, `Fast · 1.25×` (en).
- New i18n keys `player.rateSlow` / `player.rateNormal` / `player.rateFast`
  in both locales, next to the existing `player.rateLabel`. The full
  `aria-label` stays `Tốc độ {rate}x` / `Speed {rate}x` — unchanged.
- No new rate level, no change to `RATES` or `cycleRate` mechanics. The
  chip keeps the `chip` class, so its target stays ≥48px via the
  `--kt-touch-min` token; no hard-coded sizes.
- Playwright locators in `e2e/player-mini.spec.ts` asserted the old bare
  `1×`/`1.25×`/`0.75×` text; they now assert the word-first labels, with
  the reason recorded in a comment at the assertion site. `prompt-text`
  locators are unaffected (that label did not change).

Consequences: a new learner reads a word they already understand from the
pause presets (Ngắn/Vừa/Dài), while the trailing × value keeps the chip
recognisable to anyone used to YouTube/Spotify speed controls. Rates
outside the known set (none today) fall back to the Normal word.

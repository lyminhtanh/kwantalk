# ADR 0087: Library card face carries the offline-download button

## Status

Accepted.

## Context

ADR 0081 put a “Đã tải / Downloaded” badge on the library card, but starting an offline download (`card.prefetch` → `prefetchVoiceClips`) was still hidden inside the card's “⋯” menu, with progress only as text in that menu. Users coming from YouTube/Spotify look for a download control on the face of the row and find none; the badge only reports state, it cannot start anything.

## Decision

1. When cloud-voice prefetch is available for the card (`canPrefetch`, unchanged gate: cloud voice enabled, clip storage on, worker URL/key saved, practice language English) and the lesson has sentences, the card face shows a download button (`card.downloadBtn` “Tải xuống” / “Download”, shared `download` icon from the icon set) next to Play and “⋯”. Its touch height is the `--kt-touch-min` token (48px), never a hardcoded value.
2. States share the one `prefetchVoice` flow and its `prefetchProgress` state with the menu item:
   - not downloaded: tapping the face button downloads the whole lesson exactly as the menu item does; the card-tap-to-play handler already ignores taps on buttons, and the click also stops propagation.
   - downloading: the button is disabled (`aria-live`) and reads `card.prefetching` with the `done/total` progress.
   - fully downloaded: the button is disabled and reads `card.downloadedBtn` “Đã tải” / “Downloaded”, matching the ADR 0081 badge, whose condition is unchanged — `allTextsStored` over the voice clip cache. The badge in the meta line stays as the detailed “works offline” statement.
3. The “⋯” menu keeps its prefetch item. Both surfaces call the same function and show the same progress, so they cannot diverge; keeping the menu item preserves the existing muscle-memory path and the menu as the place where related actions (open player, listen to original) live.
4. Scope: face affordance + progress only. No change to the badge condition, the downloaded filter pill, prefetch/quota behaviour, or when stored clips are considered.

## Consequences

- A first-time user finds “download for offline” on the card itself, as in YouTube/Spotify, without opening “⋯”.
- Progress is visible on the face, so a slow multi-sentence download does not look stuck.
- The card's title row carries Play + Download + “⋯”; on narrow screens the title truncates first (existing behaviour), controls keep their touch size.
- Home initial JS grew by the two new i18n labels (24 B gzip over the old total); the ADR 0046 perf budget is raised by 1 KiB in `scripts/perf-budget.mjs` with the reason recorded there.

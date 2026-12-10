# ADR 0090: The "⋯" menu download item mirrors the card-face download button

## Status

Accepted.

## Context

The same offline-download job had two different names: the card face (ADR 0088) reads `card.downloadBtn` (“Tải xuống” / “Download”), while the “⋯” menu item read `card.prefetch` (“Tải giọng cho cả bài” / “Download voice for whole lesson”). After a lesson finished downloading, the face button flipped to the disabled `card.downloadedBtn` (“Đã tải” / “Downloaded”) state, but the menu item kept its actionable label — a first-time user could not tell whether the download was done or still needed, and could pointlessly re-trigger a fully-stored prefetch from the menu.

## Decision

1. The menu item uses the same label keys as the card-face button (ADR 0088, decision 2), selected by the same state:
   - not downloaded: `card.downloadBtn`, clickable;
   - downloading: disabled, reads `card.prefetching` with the existing `prefetchProgress` (`done/total`) — the progress value the face button already shows, no new flow or state;
   - fully downloaded: disabled, reads `card.downloadedBtn`, exactly like the face button. The condition is the unchanged `downloaded` prop (ADR 0081 badge condition, `allTextsStored` over the voice clip cache), so the menu can never claim “Đã tải” while the badge is absent, or vice versa.
2. Chosen over hiding the menu item when downloaded: the disabled “Đã tải” entry is the menu's own answer to “is it done?”, mirrors the face button one-for-one, and keeps the menu layout stable. A hidden item would leave the user guessing whether the action exists at all.
3. The now-unused `card.prefetch` label is removed in both languages. `prefetchVoice` / `prefetchVoiceClips`, the quota/offline/done notices, and the already-stored short-circuit inside the flow are unchanged — only the two surfaces' presentation caught up with each other. The guide page (`docs/guide/cloud-voice.md`) now names the button “Tải xuống” as well.

## Consequences

- One job, one name, on both surfaces, in both languages; the menu reports completion instead of inviting a useless re-download.
- Re-clicking a fully-downloaded lesson from the menu no longer reaches the “đã được lưu sẵn” notice — that outcome is now stated by the disabled item itself. The flow's internal already-stored handling is untouched for any other caller.
- Two dead i18n labels removed; no new strings, negligible bundle effect (within the ADR 0046 perf budget, `scripts/perf-budget.mjs` unchanged).

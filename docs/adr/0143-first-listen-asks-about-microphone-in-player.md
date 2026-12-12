# ADR 0143 — First-listen microphone prompt in the player; speaking mode moves to the playback sheet

> Numbering note: renumbered 0142 → 0143 because PR #205 (recognition hear-the-track) took 0142 on main while this PR was in flight; 0143 is the next free number. Perf-gate follow-up: the dialog and sheet group ship as lazy chunks with route-local strings (mirroring PR #205) instead of raising the budget.

## Context

Speaking mode was toggled only on the Settings page, away from where listening happens, so learners never found it. The first play with speaking already on asked for the browser microphone permission (ADR 0133) with no explanation, which invites a reflexive denial.

## Decision

1. On the first play tap in the listen screen, when `speakingPrompt` is still `unset` in `kwankii.settings.v1` and the browser supports speech recognition, the app shows its own dialog before any audio: a short benefit line (plus the existing network-consent line when no on-device pack is present) and two buttons, "Turn on mic for speaking practice" and "Listen only, no mic". Unsupported browsers skip the prompt entirely and play normally.
2. Accepting calls `getUserMedia({audio:true})` in the same tap; granted → `speaking` becomes `local`/`network` per the on-device pack and playback continues; denied → `speaking` stays off, the `speaking.micFail` notice shows, playback continues, and `speakingPrompt` is recorded `on` (asked once, not re-asked). Declining records `speakingPrompt="off"` and plays normally; it is never asked again.
3. The toggle moves to the playback-settings sheet with the full former Settings-page logic: description, on-device pack install row, network-consent checkbox gating the switch, and the mic-permission call on enable (also recording `speakingPrompt="on"`). The group is hidden when recognition is unsupported. The speaking section is removed from the Settings page and the guide now points to the listen screen.
4. Learners who already enabled speaking from the old Settings page keep it: a saved `speaking` of `local`/`network` implies `speakingPrompt="on"`, so their first play still asks only the browser permission directly (ADR 0133 unchanged), with no in-app dialog. Mid-lesson mic failure and `retryMic` flows are unchanged.

## Perf gate

The first cut (dialog + speaking group + strings in the shared i18n) measured 281,216 B gzip home initial JS against the 279,424 B budget. The dialog and the sheet group now ship as lazy chunks (`speaking-prompt-dialog.tsx`, `speaking-settings-group.tsx`) with route-local strings, mirroring PR #205, bringing the measure to 279,556 B. The remaining `speakingPrompt` state/persistence in providers is on the home path, so the budget rises by 256 B to 279,680 B with a note at the raise site in `scripts/perf-budget.mjs` — not silent.

## Consequences

One new persisted settings field and e2e coverage for the first-listen dialog (accept/decline/no-re-ask), the sheet toggle, and the Settings page without speaking. The two e2e tests that locked speaking to the Settings page move to the sheet.

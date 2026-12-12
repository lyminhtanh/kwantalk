# ADR 0142 — First-listen microphone prompt in the player; speaking mode moves to the playback sheet

> Numbering note: 0141 comet-jank already exists on this branch and 0142 is the next free number here; another unmerged branch also uses 0142 — renumber on merge if they collide.

## Context

Speaking mode was toggled only on the Settings page, away from where listening happens, so learners never found it. The first play with speaking already on asked for the browser microphone permission (ADR 0133) with no explanation, which invites a reflexive denial.

## Decision

1. On the first play tap in the listen screen, when `speakingPrompt` is still `unset` in `kwankii.settings.v1` and the browser supports speech recognition, the app shows its own dialog before any audio: a short benefit line (plus the existing network-consent line when no on-device pack is present) and two buttons, "Turn on mic for speaking practice" and "Listen only, no mic". Unsupported browsers skip the prompt entirely and play normally.
2. Accepting calls `getUserMedia({audio:true})` in the same tap; granted → `speaking` becomes `local`/`network` per the on-device pack and playback continues; denied → `speaking` stays off, the `speaking.micFail` notice shows, playback continues, and `speakingPrompt` is recorded `on` (asked once, not re-asked). Declining records `speakingPrompt="off"` and plays normally; it is never asked again.
3. The toggle moves to the playback-settings sheet with the full former Settings-page logic: description, on-device pack install row, network-consent checkbox gating the switch, and the mic-permission call on enable (also recording `speakingPrompt="on"`). The group is hidden when recognition is unsupported. The speaking section is removed from the Settings page and the guide now points to the listen screen.
4. Learners who already enabled speaking from the old Settings page keep it: a saved `speaking` of `local`/`network` implies `speakingPrompt="on"`, so their first play still asks only the browser permission directly (ADR 0133 unchanged), with no in-app dialog. Mid-lesson mic failure and `retryMic` flows are unchanged.

## Consequences

One new persisted settings field and e2e coverage for the first-listen dialog (accept/decline/no-re-ask), the sheet toggle, and the Settings page without speaking. The two e2e tests that locked speaking to the Settings page move to the sheet.

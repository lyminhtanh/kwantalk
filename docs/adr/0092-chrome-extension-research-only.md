# 0092 — Chrome extension: research only, no implementation yet

Context: a PO research pass assessed building a Chrome extension (Manifest V3)
to widen KwanTalk — sidePanel study beside the current tab, reading selected
text aloud via an offscreen document (`speechSynthesis`), sending a chosen
passage into the web app through `externally_connectable` /
`onMessageExternal` into the app's own IndexedDB, review reminders from
`review.due`, and quick commands. Full findings:
`docs/research/chrome-extension-potential.md`.

## Decision

Research only. No extension is built and no app code changes in this PR.
The research's staged plan (spike → MVP → reminders) is the agreed next step
if the owner approves implementation, gated on the five grill questions in
the research file — in particular whether assistant-fetched visible YouTube
captions override the no-link-fetch rule of ADR 0055, and whether mobile
Chrome is in scope.

## Verification

Docs-only change. Chrome API claims cite official
developer.chrome.com references; KwanTalk anchors cite current code
(`src/lib/speech/browser.ts`, `src/app/import/page.tsx`, `src/lib/capture.ts`,
`src/lib/review.ts`, `src/lib/audio-store.ts`). Speculation explicitly marked
`[suy đoán]` in the research file.

## Out of scope

Writing the extension, changing import behaviour, store submission, and any
YouTube caption fetching.

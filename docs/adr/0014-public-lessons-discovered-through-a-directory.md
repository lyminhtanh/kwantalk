---
status: accepted
---
# Share public lessons through a directory that holds no lesson text

A learner can publish a lesson so that others can find and import it. The lesson text stays in the publisher's own Cloudflare account (the Worker from ADR 0004, with a KV store). A shared Directory, run by the Kwankii owner on a Cloudflare Worker with a D1 database, only lists what exists and where to fetch it: title, language, topic, level, the address of the publisher's feed, dates, and an optional display name. Other learners search the Directory and import a copy only when they choose to, through the import path of ADR 0012. Publishing is for people who set up the Worker; reading and importing need nothing.

The Directory does not trust what a publisher sends. When a Worker registers, the Directory fetches the feed itself and records only what it reads there. It refetches each feed daily and removes an entry that cannot be fetched for 14 days. The protocol carries a version number (`v1`), so a later move to several directories that exchange lists does not break existing Workers. The app has a default Directory address, changeable in advanced settings.

A publisher's Worker serves `GET /public/feed` as JSON Feed 1.1 without a key, with a short `Cache-Control` so Cloudflare answers most reads. Writing needs the app key, as before. Publishing sends only the title, language, topic, level, sentence pairs and source video link. Recordings, stored voice, progress and difficult marks are never shared.

An imported lesson is a copy. If the publisher unpublishes or deletes the lesson, the entry leaves the Directory and the learner keeps their copy. Nothing syncs after the import.

## Consequences

- Publishing makes the Worker address public, and that name is often tied to the owner's Cloudflare account. The app says so before the first publish.
- A learner who imports reaches a stranger's Worker, which can see the learner's IP address. The app says so before the first import. Search words go to the Directory, and the app says that too.
- Sentences taken from a video may be copyrighted even as plain text. The publisher ticks "I have the right to share this" before publishing. The app cannot check rights itself.
- Any viewer can report an entry, with a reason: copyright, harmful content, spam, or broken lesson. One report for copyright or harmful content hides the entry at once, because wrongly hiding costs less than wrongly keeping it. Spam and broken-lesson reports hide it only when 3 different people report it, so one stranger cannot hide someone else's lesson. "Different people" is counted by a daily hash of the reporter's IP address; the Directory never stores the address itself. One reporter can send 5 reports a day. The reporter no longer sees that entry on their own device.
- The owner reviews reports with a script on their own machine (`list-reports`, `hide`, `restore`, `ban <worker address>`), not an admin screen in the app. The Directory posts a message to a private Discord channel, through a webhook kept as a secret of the Directory, whenever a report arrives or an entry hides itself. A banned Worker cannot register again.
- The Directory serves the owner's contact address at `/about`, and the report card in the assistant shows it, so a rights holder knows where to send a request. The address is supplied by the owner and is empty until then.
- The Directory accepts only `*.workers.dev` addresses at first, limits each Worker to 100 lessons and limits registrations per hour. The app treats imported text as plain text, caps a lesson at 200 sentences and ignores anything else in the feed.
- The app, not the Worker, tells the Directory after a publish or an unpublish (`POST /register` with the feed address). The Directory trusts nothing in that call and reads the feed itself, so the caller does not matter, and the Worker needs no Directory address. If the call fails, the daily resync catches up and the assistant says the listing may be late.
- The Directory address comes from the build setting `NEXT_PUBLIC_DIRECTORY_URL`, and one device can override it. The assistant keeps a learner's reported entries in a local list so they never see them again.
- No "popular" list in the first version: counting imports means tracking readers.
- A new `/health` feature flag tells the app which of voice, AI and publishing a Worker supports.

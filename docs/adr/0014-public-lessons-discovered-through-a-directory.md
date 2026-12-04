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
- Sentences taken from a video may be copyrighted even as plain text. The publisher ticks "I have the right to share this" before publishing, any viewer can report an entry (it is hidden at once until the owner reviews it), and the owner removes entries on request. The app cannot check rights itself.
- The Directory accepts only `*.workers.dev` addresses at first, limits each Worker to 100 lessons and limits registrations per hour. The app treats imported text as plain text, caps a lesson at 200 sentences and ignores anything else in the feed.
- No "popular" list in the first version: counting imports means tracking readers.
- A new `/health` feature flag tells the app which of voice, AI and publishing a Worker supports.

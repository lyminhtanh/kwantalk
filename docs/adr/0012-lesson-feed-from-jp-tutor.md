# Read JP Tutor lessons from a feed that the home lab publishes to Cloudflare

Kwankii can subscribe to lesson feeds. The first source is JP Tutor v3 on the home lab. The browser on the learner's phone or computer fetches the feed, so the feed has to be reachable over HTTPS from anywhere, and Kwankii runs on an HTTPS page that cannot call an `http://` home lab address. Instead of opening the home lab to the internet, the home lab pushes each finished English lesson out to a small Cloudflare Worker with a KV store, and Kwankii reads from that Worker. Nothing connects into the home lab. If the home lab is off, the learner still sees the lessons already published.

A feed is JSON Feed 1.1, because each item carries sentence pairs that an XML RSS reader could not use. Each learner has a feed token, kept on their devices, and sees only their own lessons. The token reaches the app through a link whose URL fragment holds the feed address and token, as in ADR 0010. The app reads the fragment on the device, asks before saving, and removes it from the address bar. Lessons are never added by themselves: the learner picks, and an imported lesson is an ordinary lesson that can be edited and backed up.

## Consequences

- Lesson text (title, video link, sentence pairs) is copied to the owner's Cloudflare account. Nothing else leaves the home lab. The home lab holds one write key for the Worker, and the Worker only stores hashes of feed tokens.
- An imported lesson records `source id + feed item id`, so the same lesson is not imported twice, even after it is deleted, and two sources may reuse an id. The record travels with the lesson in backups.
- The app keeps `ETag`, `Last-Modified` and the last sync time per source and sends conditional requests. It shows the last fetched items when offline.
- Only English lessons are in the feed. Vocabulary, quizzes and flashcard images are left out of the first version.

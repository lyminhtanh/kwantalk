# Read lessons from JP Tutor through a private JSON Feed

Kwankii can subscribe to lesson feeds. The first source is JP Tutor v3 on the home lab, which already stores finished English lessons. A feed is JSON Feed 1.1, because every item carries sentence pairs, which an XML RSS reader could not use. The app fetches it in the browser, so the request comes from the learner's phone or computer and not from Vercel, and the feed address only needs to be reachable from that device. For the home lab that means Tailscale Serve over HTTPS, with CORS allowing the Kwankii domain. Nothing is opened to the public internet.

Each learner has their own feed token and sees only their own lessons. The token reaches the app through a link whose URL fragment holds the feed address and token, like the cloud voice link in ADR 0010. The app reads the fragment on the device, asks before saving, then removes it from the address bar. Lessons are never added by themselves. The learner picks which ones to import, and an imported lesson is an ordinary lesson that can be edited and backed up.

## Consequences

- An imported lesson remembers `source id + job id`, so the same lesson is not imported twice, even after it was deleted, and two sources may reuse a job id.
- The app stores `ETag`, `Last-Modified` and the last sync time for each source and sends conditional requests, so reopening the library costs almost nothing.
- Only the learner's own device needs Tailscale. A friend who is not on the tailnet cannot use the feed until a token-protected public route is added.
- Vocabulary, quizzes and flashcard images are left out of the first version.

---
status: accepted
---
# Set up the Worker by pasting its code in the Cloudflare dashboard

Publishing needs a Worker, and most learners cannot use a terminal or may not have a GitHub account. The "Deploy to Cloudflare" button was rejected: it needs the learner to have a GitHub or GitLab account and needs a public repository, which the private home-lab repository is not. The macOS script from ADR 0004 stays for people who are comfortable with a terminal.

The main path is a guided flow in the assistant (ADR 0016). The learner signs in to Cloudflare, creates a Worker from the "Hello World" template, opens "Edit code", pastes the Worker code that the app copies for them, and adds one secret, `APP_KEY`, which the app generates. To publish they also bind a KV store named `LESSONS`; for voice or AI they bind Workers AI named `AI`. The learner picks the features they want, and each feature adds only the steps it needs. Then the learner pastes the Worker address into the app, and the app calls `/health` to say what is still missing: the key, KV, or AI. A new Worker can take a minute or two to answer, so the app retries for a while.

The Worker code carries the Kwankii address as its default allowed origin, so `ALLOWED_ORIGINS` is only needed for a different domain. The Worker reports a version in `/health`. When the app has a newer one, the assistant shows "Worker needs an update" and walks the learner through copying the new code over the old in "Edit code". Secrets and bindings stay across code edits.

## Consequences

- Learners who will not set up Cloudflare cannot publish in the first version. They can still search and import. There is no publishing service run by Kwankii, because that would put strangers' lesson text on the owner's account; that would be a separate decision.
- The menu names and steps above come from memory of the Cloudflare dashboard and have not been tried on a real account. They are checked against Cloudflare's documentation before they go into the app, and the first real setup is treated as a test.
- That secrets and bindings stay across code edits is also unverified.
- The code the learner pastes is the file the site serves, so its SHA-256 on the setup page still lets them check it.

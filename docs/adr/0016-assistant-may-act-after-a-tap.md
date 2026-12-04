---
status: accepted
---
# Let the assistant act in the app, but only after the learner taps a button

ADR 0005 made the guide a helper that explains and links, with the learner doing every change. The community features (set up Cloudflare, publish, search, import, report) are a conversation, and a conversation that sends the learner to other screens to finish each step defeats its purpose. So the assistant may now change the app: save the Worker address and key to the cloud voice settings, send a lesson to the learner's Worker, or add a found lesson to the library.

Each change is shown first as a card that says what will happen, and it runs only when the learner taps the confirm button on that card. The assistant never acts on typed text alone, and a model's reply never starts an action (ADR 0017). The existing screens and settings are not changed. The assistant is the only place where these features appear, and imported lessons show up in the library as ordinary lessons.

## Consequences

- The `APP_KEY` is shown once on a card with a copy button, then kept only in the cloud voice settings. It is never stored in the conversation. If the learner closes the card before copying, they copy it from settings or have the app make a new one.
- Entry stays the existing `?` button. Its greeting adds quick replies: "Find community lessons" for everyone, "Set up Cloudflare" while setup is incomplete, and "Publish a lesson" once `/health` says the Worker has KV.
- The conversation text is not saved. Only the position in a flow is saved (ADR 0017).

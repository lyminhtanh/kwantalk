---
status: accepted
---
# Optional cloud voice through the learner's own Cloudflare account

Speech goes through a **speech engine** interface with an ordered fallback list per language, and the browser engine is always the last entry. A second engine, Cloudflare Workers AI, speaks English only. Each learner who wants it deploys their own Worker in their own free Cloudflare account, so the project holds no shared key and pays nothing. It is off by default, because it sends lesson text to the learner's own Cloudflare account, which ADR 0002 did not allow. Vietnamese stays on the browser engine because Cloudflare has no Vietnamese voice.

## Consequences

- Generated audio is cached in the browser by text and voice, so a repeated sentence costs no quota.
- When the daily free quota runs out or the network is gone, playback falls back to the browser engine.
- A Cloudflare paid plan is never required. The setup script tells the learner not to enable one.

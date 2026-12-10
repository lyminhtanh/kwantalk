# ADR 0102 — Static share links: expiry inside the payload, local list of created links, three sharing ways ranked

Status: Proposed (PO decision, 2026-12-10). No code in this change; this ADR fixes the scope the implementation must follow.

## Context

Today a lesson card's Share group (`src/app/my-lessons/page.tsx:297`) offers only file export: JSON (`src/app/my-lessons/page.tsx:301`, `exportLesson(false)` at `src/app/my-lessons/page.tsx:170`) and ZIP with recording (`src/app/my-lessons/page.tsx:302`). The third way that exists is publishing to the public Directory (ADR 0014), which needs the learner's own Worker — `buildPublishBody` at `src/lib/community.ts:47`, feed served by that Worker. There is no `src/lib/share-link.ts` yet (checked: no such file in the repo), so a learner who cannot or does not want a Worker has no link to send someone. The PO ask was for a no-server share link, and the scope questions were: can a link expire without a server, can the sender see/revoke links they made, and how do the three ways rank in the UI? Anything that truly needs a server must stay out.

Evidence anchors: `docs/adr/0014-public-lessons-discovered-through-a-directory.md` (public publishing is Worker-backed and opt-in), `docs/adr/0030-github-pages-as-fallback-static-deploy.md` (the app is a static export: no route handlers, no server actions — so a serverless link is the only kind that works on both deploys), `docs/adr/0037-settings-blocks-follow-enabled-features.md:8` (features needing a Worker show only when one is configured — the same rule applies here), and `GLOSSARY.md:178-184` (Public lesson / Directory / Publisher terms this ADR must not blur).

## Decision

1. **A static share link carries its own expiry.** The link is `…/#/share/<payload>` (fragment, so no server ever sees it and it works on the GitHub Pages static export per ADR 0030). The payload is the lesson data plus an `exp` field (epoch ms) set at creation, chosen by the sender (e.g. 1 day / 7 days / 30 days / never). The receiving app checks `exp` on open and shows "link hết hạn / link expired" instead of importing when past it.
2. **Expiry is a client-side honesty label, not server enforcement — say so in the UI.** Anyone who copies the payload before expiry can still open it after `exp` with a modified client, and a copied link cannot be truly revoked server-side because there is no server. The share sheet must word it as "hết hạn sau …" (recipient app stops honouring it), never as a security guarantee. Server-side revocation, view counts, and passwords are out of scope (see Decision 5).
3. **Links the sender created are listed locally.** Creating a link stores an entry on that device only (title, created date, chosen expiry, the link itself) — mirroring how ADR 0014 keeps the reporter's blocked list local. The list lets the sender re-copy a link, see which are expired, and delete an entry. Deleting an entry only removes it from this device's list; the sheet must not claim it invalidates copies already sent.
4. **The three sharing ways are ranked and labelled by what they need:**
   - **Link (no server)** — new, first choice for "send to one person quickly": needs nothing but the app address; expires per Decision 1; text only (no recording audio in a URL).
   - **File (JSON / ZIP)** — existing (`src/app/my-lessons/page.tsx:170-176`, menu at `:297-304`): permanent, works offline, learner carries the file; ZIP is the only no-server way that includes the recording.
   - **Publish publicly (Directory)** — existing (ADR 0014, `src/lib/community.ts:47`): discoverable by strangers, but needs the learner's own Worker, so it is ranked last and shown only when a Worker is configured, following ADR 0037's conditional-visibility rule. Never make publishing a prerequisite for the other two.
5. **Out of scope — anything that requires a server:** server-side revocation/kill-switch for links, short links or QR-to-server resolution, view/open counting for the sender, password-protected links, and link previews/analytics. If a future need appears, it is a new ADR against ADR 0014's Worker model, not an extension of the static link.
6. **Terminology (GLOSSARY follow-up for the implementation PR):** add "Share link" (a static, expiry-carrying link to one lesson, no account, no server) distinguished from "Public lesson" (`GLOSSARY.md:178`) and "Publisher" (`GLOSSARY.md:184`). The link way never calls a lesson "public" — anyone with the link can open it until the recipient app sees it expired.

## Consequences

- A learner with no Worker gains a sendable link (the gap behind this PO ruling); the static Pages deploy (ADR 0030) supports it with zero server code because the payload rides in the URL fragment.
- Expiry can be bypassed by a determined recipient — accepted and disclosed in UI wording (Decision 2); the feature must never be marketed as revocation or access control.
- Long lessons make long URLs: the implementation must cap payload size and fall back to telling the sender to use the file export (Decision 4) when a link would be too long, rather than truncating silently.
- The local link list (Decision 3) is per-device like localStorage elsewhere; it does not sync and is not presented as a record of who opened what.
- No code changes in this PR. The implementation (a `src/lib/share-link.ts` plus the share-sheet UI and the glossary entry) is a separate PR that must cite this ADR.

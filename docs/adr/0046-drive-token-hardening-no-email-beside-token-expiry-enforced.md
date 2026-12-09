# Drive token hardening: no email beside the token, expiry enforced on read

ADR 0028 kept the Drive access token in `localStorage` so reopening the app needs no sign-in pop-up, but it reused the stored copy with no expiry check and persisted `{token, expiresAt, email}` together. That pairs a readable credential with the account identity, and an expired token lingers until a sync happens to 401.

This hardens the minimum safely, without breaking the grant/sync flow (PO-D):

- The persisted copy is now `{token, expiresAt}` only. The account email lives in memory (`cachedEmail`) for the session and is never written next to the token. Legacy stored values that still contain `email` parse fine, keep working until they expire, and are rewritten without the field on first reuse.
- A stored token is reused only while `expiresAt` is more than the 60 s expiry buffer ahead of now — the same rule the in-memory cache already used. At or past that point the stored copy is deleted immediately and the normal token request runs, instead of handing an expired token to a sync that is bound to fail.
- Sessions signed in before this change keep working until their stored `expiresAt`; nothing about the grant, scope, or sync path changes.

## Considered and rejected: IndexedDB for the token

Moving the token to IndexedDB was assessed and not done. IndexedDB is readable by any script running in the page, exactly like `localStorage`, so it does not reduce XSS exposure; it would only obscure the token from casual inspection while adding an async migration and new failure modes to the synchronous token-read path that sync depends on. The real fixes for script-access exposure are a shorter-lived token and a smaller blast radius, not a different readable store.

## Residual risk

- Any script with page access can still read the token from `localStorage` for up to ~1 hour (Google's token lifetime). The `drive.file` scope limits it to files this app created, and disconnect revokes it, but the exposure window is unchanged by this change.
- The email is memory-only now, but it is still fetched with the same token whenever sign-in runs; it just no longer persists across reloads.
- A token store copied out of the browser profile remains valid until Google expires or the user revokes it; there is no server-side session to kill.

## Consequences

- Reopening the app still avoids a pop-up while the stored token is valid (ADR 0028 preserved).
- The first token read after expiry deletes the dead copy before requesting a fresh one, so expired credentials do not sit in storage between syncs.
- Settings/guide surfaces that showed the account email from storage now get it from the in-memory cache within the session; after a reload it reappears on the next sign-in/token fetch.

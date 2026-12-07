# Drive access token stays on the device until it expires

ADR 0023 kept Google Drive access tokens in memory only, on the theory that a silent token request would quietly replace an expired one. On phones that theory fails in practice: reopening the app loses the memory cache, the silent request needs a pop-up the mobile browser blocks, and sync stops until the learner taps sign-in again — often several times a day.

So the access token now also lives in the browser's local storage (`kwankii.driveToken.v1`), together with the account email, and is reused with no expiry check on the stored copy. Google still stops accepting a token after about an hour; the app does not watch the clock, so the first sync after that gets a 401, drops the stored token, and asks the learner to sign in again. The stored token is also dropped on disconnect and on a failed token request. No refresh token is stored and no server ever sees the token, so ADR 0023's boundary — the learner's browser holds the credential, not Kwankii — is unchanged. A learner who clears site data simply signs in once more.

## Consequences

- Reopening the app no longer needs a pop-up or a sign-in tap while Google still accepts the token.
- Roughly an hour after sign-in, one sync fails with the sign-in prompt; signing in again stores a fresh token.
- Anyone with script access to the page could read the stored token; the token only reaches files this app created (`drive.file`), and disconnect revokes it.

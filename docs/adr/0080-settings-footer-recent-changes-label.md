# 0080 — Settings footer: labelled “Recent changes” button, no commit hash on its face

Context: ADR 0077 footer showed `KwanTalk · v1.0.0 (abc1234) · date`; ADR 0078 made the line open the Recent-changes popup, and ADR 0079 grouped its contents. A non-technical PO (2026-12-10) still could not tell what the short code in parentheses meant or that tapping the line opens “Thay đổi gần đây”.

## Decision

1. **Footer face:** the footer button reads `{recentChangesTitle} · v{APP_VERSION}` in the UI language (vi: “Thay đổi gần đây · v1.0.0”; en: “Recent changes · v1.0.0”). The short commit hash and build date are dropped from the button face only.
2. **Unchanged:** `data-testid`s (`app-version-footer`, `app-version-line`), the popup, its grouped data, focus return on close/Esc, and the popup-foot version line (full `appVersionLine()`, hash included) stay exactly as ADR 0078/0079. The visually-hidden `settings.appVersion` keywords remain so Settings search for “phiên bản/version/about” still matches.
3. **Test:** `settings-gating` asserts the button face names “Thay đổi gần đây”, carries the version, and shows no `(hash)` — the label is the discoverable affordance PO users asked for.

## Out of scope

Removing the hash from the popup diagnostics line, translating commit summaries (ADR 0079), any popup content change.

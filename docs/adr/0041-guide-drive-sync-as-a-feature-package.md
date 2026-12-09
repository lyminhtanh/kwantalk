# Guide Drive sync as a feature package behind ports

The guide Drive flow was split across the host: the state machine and its storage sat in `src/lib/guide/flow/drive-flow.ts` / `drive-storage.ts`, the card in `src/app/guide-drive-card.tsx`, and the browser adapter was an inline object in `guide-chat.tsx` that statically imported the Drive auth and Drive API modules into the guide-chat chunk. This ADR packages it as the second deep module in `src/lib/`, following the cloud-voice pilot (ADR 0040): `src/lib/guide/drive/` holds the flow, its storage, the card, and a browser adapter, and the package loads lazily at the existing dynamic-import point instead of a new registry entry — the guide host already lazy-loads every flow the same way.

## Portable core and seams

- Inside the package: `drive-flow.ts` (state machine, `DriveServices`, `INITIAL_DRIVE`), `drive-storage.ts` (unchanged load/save and the existing `kwankii:guide-flow:drive` key), `card.tsx` (`DriveCard`, type-only flow imports), and `browser.ts` (`browserDriveServices`, moved verbatim from the guide-chat inline object). The intent matcher stays in `flow/intents.ts`; the test moved with the flow and its expectations are unchanged (parity: exactly one first sync after the grant, retry syncs without signing in again).
- Outside the package: `guide-chat.tsx` remains the only host that opens/closes the card and holds state; the sync engine (`syncNow`) and the Drive API stay outside and are reached only through ports. No npm package, no `packages/` tree — the pilot precedent is a deep module in `src/lib/`.
- Three seams are added, three kept. Kept: `configured`, `originSupported`, `active`. Added: (i) `SyncTrigger` (`grant`/`manual`/`eod`, ADR 0036) parameterises `syncNow` so the package never learns the activation schedule — connect and retry-after-grant pass `grant`, the card's sync-now passes `manual`; (ii) `OnChooseCloudflare`, an optional callback the flow invokes on `CHOOSE_CLOUDFLARE` so a host can open its setup flow without the package importing it (the current host leaves it unset and keeps the existing guidance card, unchanged behaviour); (iii) `CardHost` (`busy`, `onEvent`, `onChooseCloudflare`) is the single prop surface the card renders through. The adapter's `enable()` still bundles token + folder creation + prefs write, as before.
- Lazy loading is completed at the one existing point: `sendDrive` dynamically imports the flow and the browser adapter together, and `DriveCard` is loaded with `next/dynamic` from the same package, so `drive/auth` and `drive/drive` leave the initial guide-chat chunk. No UI changed, so no design tokens were touched.

## Toggle and storage

- No new feature flag and no new storage key. Whether Drive sync is on remains the sync prefs `backend` (`off`/`google-drive`/`cloudflare`, `src/lib/sync.ts`) plus the build-time `NEXT_PUBLIC_GOOGLE_CLIENT_ID` configuring `configured()`; Settings block visibility still follows ADR 0037. Turning the package off (no client ID, or backend `off`) deletes nothing — prefs, token and Drive files stay exactly as they were.
- Rollback is moving the files back and restoring the static import in `guide-chat.tsx`; no data format changed, so there is nothing to migrate or undo.

## Supersession

- ADR 0017 (guide flows as state machines): not superseded — the machine, its pure-core shape and one-card-at-a-time host behaviour are preserved verbatim.
- ADR 0036 (Drive triggers) and ADR 0037 (Settings blocks): untouched. ADR 0040: followed as the template; this package needs no feature-registry entry because the guide host's per-flow dynamic import already is its loader, and the value is the proven seam shape, not chunk size.

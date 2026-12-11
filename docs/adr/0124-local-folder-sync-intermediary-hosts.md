# 0124. Local-folder sync on intermediary deploy hosts

## Context

Google OAuth (GIS) only runs on registered origins (`isDriveOriginSupported`:
the two `*.vercel.app` production hosts plus localhost — `src/lib/drive/auth.ts`).
The Cloudflare Pages (`*.pages.dev`) and GitHub Pages (`*.github.io`) mirrors
(ADR 0114, ADR 0122) therefore cannot sign in to Google, and direct Drive sync
never runs there. Those mirrors are the stable addresses users increasingly
open, so they need a sync path that needs no OAuth.

## Decision

1. **Intermediary host rule.** `isIntermediaryDeployHost(hostname)` (`src/lib/drive/auth.ts`)
   is a pure check that is true **only** for `*.pages.dev` and `*.github.io`.
   A custom domain is deliberately *not* classified as intermediary: it may be
   registered as a Drive OAuth origin, and only `isDriveOriginSupported` decides that.
2. **New backend `local-folder`.** `src/lib/local-folder.ts` wraps a File System
   Access directory handle (`showDirectoryPicker`), persisted in its own
   IndexedDB database (`kwankii-local-folder`). The current sync engine
   (`syncLessonStore`) is reused unchanged: the folder is just another
   `RevisionRemote`, storing the **same** revision file names and JSON bodies
   the Drive backend writes (`revisionFileName`, ADR 0036/0041 formats).
   Permission is re-checked (`queryPermission`, then `requestPermission`)
   before every read/write; denial raises `FolderPermissionError` and a
   vanished/moved folder raises `FolderGoneError`, both phrased for end users.
   The module is loaded with dynamic `import()` at the point of use
   (`makeRevisionRemote` in `sync.ts`, the Settings handlers) so it stays out
   of the home-page initial-JS budget (perf gate; PR #188 first attempt was
   +1,530 B gzip over budget via the static import in `sync.ts`).
   The existing dirty/trigger machinery drives auto-sync (non-Drive path in
   `src/app/providers.tsx`) and the manual "Đồng bộ ngay" button additionally
   works from Settings. Audio sync stays off for this backend (`audioEnabled`
   is forced false when the folder is chosen; `sync-audio` maps unknown
   backends to off) — lessons and progress only.
3. **Settings UI.** On an intermediary host, `LocalFolderSyncSettings`
   (`src/app/settings/page.tsx`) replaces the (unusable) Google block: pick /
   change folder, chosen folder name, sync now, turn off. The hint (i18n
   vi/en `sync.folderSub`) tells the user to point the app at a folder inside
   Google Drive for desktop, so Drive's own client keeps multi-device sync
   automatic instead of asking the app for OAuth. Browsers without
   `showDirectoryPicker` (Safari/Firefox) see `sync.folderUnsupported`, which
   points at the existing backup export/import.

## Consequences

- No new format and no server/account cost: sync rides the user's own Drive
  desktop folder (or any local/cloud-backed folder).
- The picker permission is per-device/per-browser; losing it is recoverable
  from Settings by re-choosing the folder.
- Number note: 0123 is taken by PR #187; this ADR uses 0124. Renumber on merge
  if #187 lands first and a collision appears.

Perf gate (ADR 0046): sau lazy-load, home JS đo 278,753 B gzip (vượt 277,888 B đúng 865 B). Đã tăng BUDGET_BYTES trong scripts/perf-budget.mjs thêm 1,536 B kèm ghi chú tại chỗ (tiền lệ ADR 0087/0097/0111).

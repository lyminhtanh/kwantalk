# 0155 — Folder permission is interactive-only

Chrome Android grants File System Access folder permission only until all tabs of the site are closed (stated in Chrome's own dialog), so on a new session `queryPermission()` returns `prompt` again. That expiry is platform behaviour and cannot be avoided by the app.

Therefore the app never calls `requestPermission()` on automatic paths (app open, background sync, data changes): `ensureFolderPermission` defaults to query-only and throws `FolderPermissionError` when permission is not already `granted` in the current tab session. Permission is requested only from a direct user gesture — pressing "Sync now" in the local-folder settings card, `syncNow("grant")` after picking/signing in, or the "Cấp lại quyền thư mục" (re-grant) button shown after a permission error. This prevents Chrome's "Allow this site to view and copy files?" dialog from appearing unprompted on every app open.

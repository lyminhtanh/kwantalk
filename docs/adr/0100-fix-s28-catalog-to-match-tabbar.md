# 0100 — Fix S28 catalog row to match the current 4-tab tabbar

Status: accepted (2026-12-10)

Context: PO session S28 audited `origin/main` (`app-chrome.tsx:571-615`)
against `docs/screen-catalog.md`. The catalog row S28 described a tabbar
with tabs "Học/Lịch/Thêm" and "two entry points to Thêm bài" (tab + header
button). The code has four tabs — Học, Lịch ôn, Thư viện, Cài đặt — and
"Thêm bài" exists only as the global header button (`nav.addLesson`,
hidden on `/import`; ADR 0096 removed the duplicate Library-page button,
PR #154). The catalog row was stale, not the code.

Decision:

- Correct only the S28 row in `docs/screen-catalog.md`: 4 tabs
  Học/Lịch ôn/Thư viện/Cài đặt; "Thêm bài" only on the header, hidden on
  `/import`; note the Lịch pill badge (`2 câu` / `99+ câu`,
  `schedule-tab-badge`, full `aria-label`) and active-tab highlighting
  only on exact `pathname === tab.href`. No other catalog rows change.

Consequences: PO sessions following S28 walk the navigation that actually
exists; no app behaviour changes (docs-only).

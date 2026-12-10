# 0096 — Library has one "Thêm bài" button: the global header one

Status: accepted (2026-12-10)

Amends: ADR 0032 (Library header carried its own "+ Thêm bài"), ADR 0035 (topbar shown on Library again)

Context: PO walk S28 point 3 found two identical "Thêm bài" buttons stacked on
`/my-lessons`: the global topbar link in `app-chrome.tsx` (shown on every route
except `/import`) and the page's own `.lib-add` link right below it. Two
identical adjacent exits made the user hesitate over which to tap. Checked
every other route for the same duplication: Home (`page.tsx`) links to
`/import` with distinct labels ("Tạo bài đầu tiên…"), and no other page renders
its own "Thêm bài" link, so only the Library duplicates the header button.

Decision:

- Remove the Library page's own `.lib-add` "Thêm bài" link (and its CSS), and
  the `.shell-library .topbar a.btn { display: none }` rule that hid the global
  header button on this route; the global topbar button is the single visible
  "Thêm bài" exit on `/my-lessons`. Its
  destination (`/import`) and behaviour are unchanged, as is the empty-state
  hint ("Bấm ＋ Thêm bài ở trên…"), which now points at the header button.

Consequences: the Library shows exactly one visible "Thêm bài" link. Playwright
`bottom-nav.spec.ts` asserts count 1 on `/my-lessons` (in the topbar, no
`.lib-add`); `my-lessons.spec.ts` flows that click "Thêm bài" now land on the
header button — same destination.

# 0061 — Home "today" due CTA on the same dueCount source

Status: accepted (2026-12-09)

Amends: ADR 0052 (schedule hero today line), ADR 0054 (schedule tab badge)

Context: A cross-platform end-user walk (2026-12-09) flagged Home against
Duolingo habits: users opening the app look first for today's count. KwanTalk
kept that number only behind the Lịch ôn tab (badge + hero line), so due
sentences were easy to forget.

Decision:

- Home (right after the page title/sub, above the recent cards) shows one
  "Hôm nay còn {count} câu cần ôn" line (`home.todayDue`) plus an "Ôn ngay"
  button (`schedule.reviewNow`) linking straight to `/schedule`, only while
  the count is real and > 0. At 0 the block is hidden entirely.
- The count is the SAME source as the tab badge (ADR 0054) and the Lịch ôn
  hero line (ADR 0052): `dueCount(store, nowMs)` from `review-schedule.ts`,
  with the same `nowMs === null ? 0` client-only guard and 60s refresh as the
  badge in `app-chrome.tsx`. No second counter, no recount that can drift.
- No streak and no daily goal are invented: the line states only the real
  due queue length (overdue included, exactly as badge/hero already define
  "today").
- Styling reuses design tokens only (`--surface`, `--line`, `--kt-touch-primary`
  = 52px in `brand.ts`): `.home-today` mirrors `.sched-hero`, the button is
  `.btn.primary` so it is ≥52px tall by token.

Consequences: the today hook is visible at app open without a new counting
path; badge, hero and Home can never disagree. Playwright covers it at 390px
in `home-onboarding.spec.ts` (visible + ≥52px + navigates to /schedule, hidden
at 0) and cross-checks the same count against the Lịch ôn hero in
`lich-on.spec.ts`.

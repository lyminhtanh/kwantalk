# 0054 — Schedule tab carries a real due-count badge

Status: accepted (2026-12-09, from cross-platform PO walkthrough finding 5)

## Decision

The "Lịch ôn" tab in the bottom tabbar shows a small count badge on its icon
(`schedule-tab-badge`) whenever real due sentences exist. The count is the
exact length of the review queue from ADR 0052 — `dueCount(store, now)` over
`dueQueue(scheduleItems(store), now)`, i.e. the same number as the schedule
hero line "Hôm nay còn X câu", overdue sentences included. Counts above 99
render as "99+". The badge is hidden at 0. It refreshes on store changes and
on a 60s tick, so sentences becoming due surface without a reload.

The badge is **shown regardless of the reminders switch**: the schedule tab
itself is always visible (ADR 0048) and the switch only governs reminders, so
the badge follows the real queue, not the switch. This keeps one simple rule
— badge present iff sentences are due today.

No streak, XP or daily-goal number is shown: no real streak data exists, so
nothing is invented (same stance as ADR 0049).

## Accessibility

The badge itself is `aria-hidden`; the tab link carries the full label
(e.g. "Lịch ôn. 3 câu cần ôn hôm nay" via `nav.scheduleBadge`) whenever the
count is > 0, and the plain tab label otherwise.

## Unchanged

- Tabbar height/layout: the badge is absolutely positioned on the icon corner
  with design tokens only (`--danger`, `--surface`, `--kt-font-meta`); the
  tabbar box does not grow.
- Due calculation, grouping and the schedule page (ADR 0052) are untouched.
- The reminders switch behaviour is untouched (see above).

## Consequences

- `review-schedule.ts` gains `dueCount(store, nowMs)` beside `dueQueue`, unit
  tested in `review-schedule.test.mjs`.
- Playwright: `lich-on` asserts the badge count/aria-label at 390px with the
  reminders switch off, and `bottom-nav` asserts no badge renders when nothing
  is due.

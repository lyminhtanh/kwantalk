# Schedule tab is always visible; reminders toggle lives on the page; push deferred

The Lịch ôn tab now is shown by default in the bottom tabbar for every user. Previously it only appeared after the learner opened the assistant (or otherwise wrote `kwankii.schedule.v1.enabled`), and /schedule with the preference off showed only an "open the assistant" button — the feature with the strongest retention value was hidden behind a chat flow.

The existing preference is repurposed as the in-place reminders toggle on /schedule (`role="switch"`, same pattern as the other `.switch-input` switches). Toggling it writes the same stored preference through `writeSchedulePrefs`; it no longer gates the tab or the page content, so turning reminders off never hides due sentences or history. The assistant's schedule card still writes the same preference and stays consistent through the existing `SCHEDULE_PREFS_EVENT`.

The top of /schedule shows one plain-language status line (`schedule.dueTodayCount`): how many sentences are due by end of today, counted from the existing `scheduleItems` projection (due now, overdue, unscheduled-difficult, or due later today). No streak is shown, because no trustworthy streak source exists in the store.

Push notifications for review reminders are explicitly deferred: there is no notification permission flow, service-worker push subscription, or server-side sender in this change. The toggle therefore records intent only; a future ADR can wire it to real push without changing the preference key.

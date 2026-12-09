# Schedule opens narrowed to today; "Xem tất cả" reveals everything

Opening Lịch ôn previously showed every group (overdue / today / tomorrow / next 7 days / later), and the learner had to tap a day on the 7-day strip to narrow the list. That mirrors a calendar browse, not the daily review loop: what matters on arrival is what is due now or later today.

The page now opens with the strip's day 0 ("Hôm nay") preselected. `dayOffset` already clamps every past day to offset 0, so the narrowed list is exactly overdue plus due-later-today sentences, from the real `scheduleItems` data — no new filter and no change to the Leitner ladder or stored review state. Tapping another day on the strip shows that day; the explicit **Xem tất cả** button (`schedule.viewAll`, ≥48px via `.btn`) clears the day filter and shows all groups including upcoming, and **Chỉ hôm nay** (`schedule.viewToday`) returns to the narrowed view. The strip buttons no longer toggle back to "all" when tapped twice — widening is only through Xem tất cả, so the way back is never a hidden state.

Unchanged from ADR 0048: the `schedule.dueTodayCount` status line ("Hôm nay còn X câu") and the in-place **Nhắc ôn** reminders switch stay at the top and keep working independently of the day filter.

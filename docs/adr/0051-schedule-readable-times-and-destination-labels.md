# Schedule due times at body size with full units; view labels name their destination

A virtual end-user walkthrough (source result points 2–3) found two confusions on Lịch ôn: the relative due text ("Còn … phút" / "Quá hạn … giờ") sat in a bare `<small>` with no explicit font token, and "phút"/"giờ" was easy to misread at a glance; and the same words "Xem tất cả" were used for three different destinations — widening the schedule to all days, the home screen's link to the library, and (paired with "Chỉ hôm nay") narrowing back to today.

Decision: the due-time text in upcoming cards gets a `due-time` class at the `--kt-font-body` token (16px, from `BRAND_FONT.body` via `scripts/sync-brand.mjs`) instead of the browser-default `<small>` size — one token step up, no hard-coded value. The English relative-time strings spell the unit out in full ("{n} minutes overdue", "In {n} hours", and the ladder labels "10 minutes / 1 hour / 5 hours") instead of "min"/"hr"/"hrs"; Vietnamese already spelled "phút"/"giờ" out and is unchanged. No due-time calculation changes: `relText`/`dueText`, the Leitner ladder and stored review state are untouched.

Labels: `schedule.viewAll` becomes "Xem tất cả các ngày" / "View all days" (it clears the day filter in place) and `schedule.viewToday` becomes "Chỉ xem hôm nay" / "View today only". The home screen's link already had its own key (`home.viewAll`, distinct from `schedule.viewAll`), so it becomes "Xem tất cả bài học" / "View all lessons" — it still goes to `/my-lessons`. No destination changes anywhere; only the words name it.

Unchanged from ADR 0049: the page still opens narrowed to today, the strip still selects a single day, and widening is still only through the view-all button.

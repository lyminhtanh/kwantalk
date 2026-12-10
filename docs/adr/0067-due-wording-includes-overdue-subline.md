# 0067 — Due-count wording: "cần ôn hôm nay", overdue subline only when real

`dueCount` (ADR 0054) counts the whole due queue, including sentences whose
due time fell on earlier days. The old lines — Home `home.todayDue`
("Hôm nay còn X câu cần ôn", ADR 0061) and the Lịch ôn hero
`schedule.todayRemaining` ("Hôm nay còn X câu. Bấm Ôn ngay.", ADR 0052) —
read as if X were only today's sentences, which misleads.

- Main lines now read "Còn X câu cần ôn hôm nay" (Home) and "Còn X câu cần
  ôn hôm nay. Bấm Ôn ngay." (hero); the tab-badge accessible name keeps the
  same honest form ("{count} câu cần ôn hôm nay", ADR 0054). The empty hero
  line reads "Không còn câu nào cần ôn hôm nay."
- A small subline `due.includesOverdue` ("gồm cả câu đã trễ") appears under
  the Home line and the hero **only when the queue really contains
  previous-day overdue sentences**: `overdueDueCount` / 
  `isOverdueFromPreviousDay` in `review-schedule.ts` count queued,
  scheduled sentences with `dueMs` before local midnight today.
  Unscheduled flagged sentences (`dueMs` 0) and sentences due earlier
  today are due today, not late, so they never trigger the subline.
- Counting is unchanged: `dueCount`, `dueQueue`, badge number and queue
  order are exactly as before (ADR 0052/0054/0061). Only words changed.
- EN mirrors: "{count} sentences to review today…" and "includes overdue
  sentences".

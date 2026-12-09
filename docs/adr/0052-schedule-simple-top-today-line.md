# 0052 — Schedule opens with one today line, rest behind a toggle

Status: accepted (2026-12-09, from beginner walkthrough finding)

## Decision

`/schedule` opens prominent with exactly one line — “Hôm nay còn X câu. Bấm Ôn ngay.” — where X is the real count from the review queue (`dueQueue`, status-ready sentences), with a single large primary “Ôn ngay” button (≥52px via `--kt-touch-primary`) directly beneath it. When the queue is empty the line reads “Hôm nay không còn câu nào cần ôn.” and no review button shows.

Everything else — reminders switch, upcoming/history tabs, the 7-day strip, overdue/upcoming groups, history cards — starts collapsed behind a “Xem tất cả các ngày” toggle (`schedule-show-all`, `aria-expanded`), closed by default. Opening it reveals the previous layout unchanged.

A beginner feared the many day columns and small counts on open; a familiar user still reaches the full PR40/PR46 view in one tap.

## Unchanged

- Due calculation, grouping, day selection, and all data (`review-schedule` logic) are untouched.
- Due labels keep PR46 readable size/unit (full “Quá hạn 1 giờ” / “Còn 2 giờ” at body size, inside the collapsed detail).
- Inner “Xem tất cả các ngày” / “Chỉ xem hôm nay” day filtering keeps working once expanded.

## Consequences

- Playwright `lich-on` updated: tests now assert the hero line/queue count and expanded-state behaviour, with reasons in comments.
- The old top-level “Hôm nay còn {count} câu đến hạn” (all items due by end of today) line is replaced by the queue-based line; the i18n key remains unused by this page.

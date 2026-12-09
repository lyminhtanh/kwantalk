# 0059 — Schedule ladder milestones live only inside an opened sentence

Status: accepted (2026-12-09, from beginner walkthrough, Lịch ôn điểm 4)

## Decision

On `/schedule`, the six spacing-ladder milestones (`10 phút`, `1 giờ`, `5 giờ`, `1 ngày`, `5 ngày`, `25 ngày` — i18n keys `schedule.iv0`–`schedule.iv5`) never appear together on the face of the page. The face shows only the today line (“Hôm nay còn X câu. Bấm Ôn ngay.”) plus “Ôn ngay”, and, once the collapsed section is opened (ADR 0052), the day strip and sentence cards. The milestone ladder (`schedule-ladder`, headed by `schedule.ladderTitle`) renders only inside the detail of the one sentence card the user has opened, where the current milestone stays highlighted as before.

A beginner reading all six milestones at once on the open page was confused; they only need today’s count and the next action. A user who wants the spacing for a specific sentence still gets it in one tap on that card.

## Unchanged

- Due calculation, grouping, day selection, and all data (`review-schedule` logic) are untouched.
- The ladder contents and highlighting inside the opened detail are unchanged (UI via existing design tokens: `--chip`, `--hl-bg`, `--ink`, `--bg`).

## Consequences

- Playwright `lich-on` gains a test asserting the milestones are absent on the face (both before and after opening the collapsed section) and present in full inside the opened sentence, with the reason in comments.

# 0057 — Schedule tab badge carries its unit; visible legend for the dots

A virtual end-user walkthrough found two unexplained marks on Lịch ôn: the bare number badge on the tab icon (is it notifications? unread messages?) and the dot rows on sentence cards, which only had visually-hidden text.

Decisions:

- **Badge shows its unit.** The visible badge now reads marquee-style "2 câu" (`nav.scheduleBadgeUnit`, vi "câu" / en "due") instead of a bare number. It stays in the same corner pill, so the tabbar height is unchanged. The full `aria-label` ("Lịch ôn. 2 câu cần ôn hôm nay", ADR 0054) is unchanged.
- **One visible legend at the top of the schedule list.** `schedule.dotsExplain` is rendered once, above both the Upcoming and History lists: green dots on a card are the review levels reached (more green dots, further next review); inside an opened sentence, the practice dots are green for an OK round and red for a not-yet round.

Meaning checked against the code before writing the words (not invented): card dots render `index <= item.level`, where `level` is `review.step` clamped to the interval ladder (`src/app/schedule/page.tsx` `dots()`, `src/lib/review-schedule.ts`), and `nextReview` increments `step` on a correct grade and resets it to 0 on a wrong one (`src/lib/review.ts:16`). So green card dots are levels reached, not one dot per grade. The `.hs` practice dots are one per stored grade (`grade.ok`), styled green when OK and danger-red otherwise (`src/app/globals.css` `.hs i` / `.hs i.ok`).

No data or counting changes. Playwright `lich-on` asserts the "2 câu" badge text and the visible legend at 390px; `bottom-nav` still asserts no badge when nothing is due.

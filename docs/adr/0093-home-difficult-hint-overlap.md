# 0093 — Home difficult hint states the overlap with today's due count

Context: a non-tech virtual-user PO round (`origin/main@046e483`, point 1) found the two stacked home cards confusing. The today card ("Còn N câu cần ôn hôm nay") counts `dueCount(store, nowMs)` (`src/lib/review-schedule.ts`, via `src/app/page.tsx`), while the difficult card counts every pair with the `difficult` flag across the library (`difficultCount`, `src/app/page.tsx:25-26`). The difficult button opens `playDifficult()` (`src/app/providers.tsx`), which plays exactly the flagged pairs in "difficult" mode — not the review/due queue. So the two sets overlap but neither contains the other: a flagged sentence may or may not be due today, and many due sentences are not flagged. The old subline ("Bấm Ổn để câu rời danh sách") said only how to leave the list and nothing about the relationship between the two numbers.

## Decision

1. **Correct the vi/en wording to state the true relationship**: `home.difficultHint` becomes "Câu tôi đã đánh dấu khó — có câu cũng tới hạn hôm nay, có câu chưa. Bấm Ổn để câu rời danh sách" / "Sentences I marked difficult — some are due today, some are not. Tap Got it to remove a sentence from the list". It keeps the "tap Ổn to remove" instruction and adds that the difficult set only partly overlaps today's due set.
2. **No logic change**: either count, `playDifficult()`, and the show/hide condition (`difficultCount > 0`) are untouched; this is wording only.

## Verification

- `e2e/home-onboarding.spec.ts`: the home priority-order test (where today + difficult cards coexist) also asserts the new hint text, with the reason above (the hint must name the partial overlap, not only the exit instruction).
- lint / typecheck / unit / worker tests pass; perf budget unchanged (string literals only).

## Out of scope

- Changing either count, merging the two cards, or reordering card priority (ADR 0063).
- Other "câu khó" labels that correctly mean the flagged subset (library/card counts, ADR 0049 moment-of-marking hint).

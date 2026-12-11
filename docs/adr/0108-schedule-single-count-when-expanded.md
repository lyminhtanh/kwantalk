# ADR 0108 — Schedule page shows the due count and Ôn ngay once when expanded

Review-A #3: in the expanded Schedule view the same queue count appeared twice (hero `schedule.todayRemaining` and `sched-sum` `schedule.dueNowCount` when `showAll`), with two Ôn ngay buttons, and the long `schedule.dotsExplain` legend repeated detail already on each card.

## Decision

- The `sched-sum` in the expanded Upcoming tab is the single canonical place for the due-now count and the Ôn ngay button (`data-testid="schedule-due-now"`). When `showAll && tab === "up"`, the hero count line, overdue note and hero button are not rendered. Collapsed, and on the History tab (whose summary has no count/button), the hero stays — testids `schedule-due-today` / `schedule-review-now-hero` are unchanged.
- `schedule.dotsExplain` is shortened to one sentence in VI/EN; the practice-dot (green/red) detail lives in the per-card `detail()` already shown when a sentence is opened.
- Tokens only, no new styles; perf budget unchanged (rendering fewer nodes when expanded).

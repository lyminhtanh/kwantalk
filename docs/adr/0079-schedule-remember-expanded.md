# 0079 — Lịch ôn remembers the expanded/collapsed choice

Context: the schedule page opened narrowed (`showAll=false`, local state only, ADR 0052). Returning users who habitually check upcoming/history paid 1–2 extra taps every visit and lost context (long-term-user PO, điểm 3).

## Decision

1. **Storage:** add `expanded: boolean` to the existing schedule prefs object (`kwankii.schedule.v1` in `src/lib/review-schedule.ts`) — the same key/mechanism already storing `enabled`. No new key.
2. **Default:** absent or `false` → narrowed, exactly as before (first visit unchanged).
3. **Toggle:** tapping "Xem tất cả các ngày" / "Thu hẹp" writes `expanded` immediately; re-entering `/schedule` restores it. Collapsing is remembered too.
4. **Merge on write:** `writeSchedulePrefs` now takes a partial and merges over the stored prefs, so toggling `enabled` alone (reminders switch, guide card) never clobbers `expanded`, and vice versa. The existing `SCHEDULE_PREFS_EVENT`/`storage` listeners already re-read prefs, so all surfaces stay in sync.
5. **Scope:** only the show-all choice is persisted — selected day, tab, and open cards remain session-local as before.

## Out of scope

Persisting tab/day/open-card state; a settings toggle for the default; cross-device sync of this pref.

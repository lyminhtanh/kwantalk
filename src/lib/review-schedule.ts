import { DAY_MS, LOW_SCORE, MAX_REVIEW_STEP } from "./review.ts";
import type { LessonStore, SentencePair } from "./lessons.ts";

const PREFS_KEY = "kwankii.schedule.v1";
export const SCHEDULE_PREFS_EVENT = "kwankii:schedule-preferences";

// ADR 0079: `expanded` remembers the Lịch ôn show-all choice in this same
// prefs object; absent/false (first visit) keeps the narrowed default.
export type SchedulePrefs = { enabled: boolean; expanded: boolean };

export const readSchedulePrefs = (): SchedulePrefs => {
  try {
    const value = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<SchedulePrefs> | null;
    return { enabled: value?.enabled === true, expanded: value?.expanded === true };
  } catch (error) {
    console.error("Could not read schedule settings", error);
    return { enabled: false, expanded: false };
  }
};

export function writeSchedulePrefs(value: Partial<SchedulePrefs>): void {
  try {
    // Merge so toggling only `enabled` (guide/reminders) never clobbers `expanded`.
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readSchedulePrefs(), ...value }));
    window.dispatchEvent(new Event(SCHEDULE_PREFS_EVENT));
  } catch (error) {
    console.error("Could not save schedule settings", error);
    throw new Error("Không lưu được cài đặt Lịch ôn trên máy này.");
  }
}

export type ScheduleItem = {
  lessonId: string;
  lessonTitle: string;
  pair: SentencePair;
  pairIndex: number;
  level: number;
  dueMs: number;
  unscheduled: boolean;
};

export function scheduleItems(store: LessonStore): ScheduleItem[] {
  const items: ScheduleItem[] = [];
  for (const lesson of store.lessons) {
    lesson.pairs.forEach((pair, pairIndex) => {
      const hasHistory = (pair.grades?.length ?? 0) > 0 || pair.review !== undefined;
      const flagged = pair.difficult || (pair.stats !== undefined && pair.stats.last < LOW_SCORE);
      if (!hasHistory && !flagged) return;
      items.push({
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        pair,
        pairIndex,
        level: Math.min(Math.max(pair.review?.step ?? 0, 0), MAX_REVIEW_STEP),
        dueMs: pair.review?.due ?? 0,
        unscheduled: pair.review === undefined,
      });
    });
  }
  return items;
}

export function dueQueue(items: ScheduleItem[], nowMs: number): ScheduleItem[] {
  return items
    .filter((item) => item.dueMs <= nowMs)
    .sort((a, b) => a.dueMs - b.dueMs);
}

// ADR 0054: the schedule tab badge count is exactly the queue length behind
// the "Hôm nay còn X câu" line (ADR 0052) — overdue included, no streak invented.
export function dueCount(store: LessonStore, nowMs: number): number {
  return dueQueue(scheduleItems(store), nowMs).length;
}

const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

// ADR 0067: of the due queue, how many are scheduled sentences whose due time
// fell before local midnight (overdue from an earlier day). Unscheduled
// flagged sentences (dueMs 0, never scheduled) and sentences due earlier
// today do not count — they are due today, not late from before.
export function overdueDueCount(store: LessonStore, nowMs: number): number {
  const dayStart = startOfDay(nowMs);
  return dueQueue(scheduleItems(store), nowMs).filter((item) => !item.unscheduled && item.dueMs < dayStart).length;
}

export function isOverdueFromPreviousDay(item: ScheduleItem, nowMs: number): boolean {
  return !item.unscheduled && item.dueMs < startOfDay(nowMs);
}

export function dayOffset(dueMs: number, nowMs: number): number {
  return Math.max(0, Math.round((startOfDay(dueMs) - startOfDay(nowMs)) / DAY_MS));
}

export function dueGroup(dueMs: number, nowMs: number): number {
  if (dueMs <= nowMs) return 0;
  const offset = dayOffset(dueMs, nowMs);
  if (offset === 0) return 1;
  if (offset === 1) return 2;
  if (offset <= 7) return 3;
  return 4;
}

export type GradeHistoryEntry = {
  atMs: number;
  ok: boolean;
  lessonId: string;
  lessonTitle: string;
  pair: SentencePair;
  pairIndex: number;
};

export function gradeHistory(store: LessonStore): GradeHistoryEntry[] {
  const entries: GradeHistoryEntry[] = [];
  for (const lesson of store.lessons) {
    lesson.pairs.forEach((pair, pairIndex) => {
      for (const grade of pair.grades ?? []) {
        entries.push({ atMs: Date.parse(grade.at), ok: grade.ok, lessonId: lesson.id, lessonTitle: lesson.title, pair, pairIndex });
      }
    });
  }
  return entries
    .filter((entry) => Number.isFinite(entry.atMs))
    .sort((a, b) => b.atMs - a.atMs);
}

import { DAY_MS, INTERVAL_DAYS, needsReview } from "./review.ts";
import type { DiaryKind, LessonStore } from "./lessons.ts";

const PREFS_KEY = "kwankii.diary.v1";
export const DIARY_PREFS_EVENT = "kwankii:diary-preferences";

export type DiaryPrefs = { enabled: boolean };

export const readDiaryPrefs = (): DiaryPrefs => {
  try {
    const value = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<DiaryPrefs> | null;
    return { enabled: value?.enabled === true };
  } catch (error) {
    console.error("Could not read diary settings", error);
    return { enabled: false };
  }
};

export function writeDiaryPrefs(value: DiaryPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(value));
    window.dispatchEvent(new Event(DIARY_PREFS_EVENT));
  } catch (error) {
    console.error("Could not save diary settings", error);
    throw new Error("Không lưu được cài đặt Nhật ký trên máy này.");
  }
}

export type TimelineEntryKind = DiaryKind | "attempt" | "completed" | "created" | "recording";

export type TimelineEntry = {
  id: string;
  at: string;
  kind: TimelineEntryKind;
  lessonId: string;
  pairId?: string;
  pairIndex?: number;
};

export type TimelineOccurrence = {
  atMs: number;
  lessonId: string;
  pairId: string;
  pairIndex: number;
  overdue: boolean;
};

export type TimelineItem =
  | { atMs: number; source: "past"; entry: TimelineEntry }
  | { atMs: number; source: "future"; occurrence: TimelineOccurrence };

export function collectEntries(store: LessonStore, recordings: { lessonId: string; createdAt: string }[] = []): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  for (const lesson of store.lessons) {
    entries.push({ id: `created:${lesson.id}`, at: lesson.createdAt, kind: "created", lessonId: lesson.id });
    for (const completion of lesson.completions ?? []) {
      entries.push({ id: `completed:${completion.id}`, at: completion.at, kind: "completed", lessonId: lesson.id });
    }
    lesson.pairs.forEach((pair, pairIndex) => {
      for (const event of pair.diary ?? []) {
        entries.push({ id: `diary:${event.id}`, at: event.at, kind: event.kind, lessonId: lesson.id, pairId: pair.id, pairIndex });
      }
      for (const attempt of pair.attempts ?? []) {
        entries.push({ id: `attempt:${attempt.id}`, at: attempt.at, kind: "attempt", lessonId: lesson.id, pairId: pair.id, pairIndex });
      }
    });
  }
  for (const recording of recordings) {
    entries.push({ id: `recording:${recording.lessonId}:${recording.createdAt}`, at: recording.createdAt, kind: "recording", lessonId: recording.lessonId });
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

export function projectOccurrences(store: LessonStore, nowMs: number, horizonMs: number = tenYearsMs(nowMs)): TimelineOccurrence[] {
  const occurrences: TimelineOccurrence[] = [];
  for (const lesson of store.lessons) {
    lesson.pairs.forEach((pair, pairIndex) => {
      if (!pair.review) {
        if (needsReview(pair, nowMs)) occurrences.push({ atMs: nowMs, lessonId: lesson.id, pairId: pair.id, pairIndex, overdue: true });
        return;
      }
      let step = pair.review.step;
      let due = pair.review.due;
      if (due <= nowMs) {
        occurrences.push({ atMs: nowMs, lessonId: lesson.id, pairId: pair.id, pairIndex, overdue: true });
        step = Math.min(step + 1, INTERVAL_DAYS.length - 1);
        due = nowMs + INTERVAL_DAYS[step] * DAY_MS;
      }
      let guard = 0;
      while (due < horizonMs && guard < 1000) {
        occurrences.push({ atMs: due, lessonId: lesson.id, pairId: pair.id, pairIndex, overdue: false });
        step = Math.min(step + 1, INTERVAL_DAYS.length - 1);
        due += INTERVAL_DAYS[step] * DAY_MS;
        guard += 1;
      }
    });
  }
  return occurrences.sort((a, b) => a.atMs - b.atMs);
}

function tenYearsMs(nowMs: number): number {
  const limit = new Date(nowMs);
  limit.setFullYear(limit.getFullYear() + 10);
  return limit.getTime();
}

export function buildTimelineItems(store: LessonStore, recordings: { lessonId: string; createdAt: string }[], nowMs: number): TimelineItem[] {
  const past: TimelineItem[] = collectEntries(store, recordings)
    .map((entry) => ({ atMs: Date.parse(entry.at), entry }))
    .filter((item) => Number.isFinite(item.atMs))
    .map((item) => ({ atMs: item.atMs, source: "past" as const, entry: item.entry }));
  const future: TimelineItem[] = projectOccurrences(store, nowMs).map((occurrence) => ({
    atMs: occurrence.atMs,
    source: "future" as const,
    occurrence,
  }));
  return [...past, ...future].sort((a, b) => a.atMs - b.atMs);
}

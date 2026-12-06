import type { Lesson, LessonStore } from "./lessons";

export type LessonRevision =
  | { formatVersion: 1; deviceId: string; entityId: string; changedAt: string; revisionId: string; kind: "lesson"; lesson: Lesson }
  | { formatVersion: 1; deviceId: string; entityId: string; changedAt: string; revisionId: string; kind: "progress"; fields: Record<string, ProgressField> }
  | { formatVersion: 1; deviceId: string; entityId: string; changedAt: string; revisionId: string; kind: "tombstone" };

export type ProgressField = { changedAt: string; deviceId: string; revisionId: string; value: unknown };
export const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export function compareRevisions(a: LessonRevision, b: LessonRevision): number {
  return a.changedAt.localeCompare(b.changedAt)
    || a.deviceId.localeCompare(b.deviceId)
    || a.revisionId.localeCompare(b.revisionId);
}

export function mergeLessonRevisions(local: LessonStore, revisions: LessonRevision[], now: number): LessonStore {
  const winners = new Map<string, Extract<LessonRevision, { kind: "lesson" | "tombstone" }>>();
  const progress = new Map<string, Map<string, ProgressField>>();
  for (const revision of revisions) {
    if (revision.formatVersion !== 1 || !revision.entityId || !Number.isFinite(Date.parse(revision.changedAt))) continue;
    if (revision.kind === "tombstone" && now - Date.parse(revision.changedAt) > TOMBSTONE_TTL_MS) continue;
    if (revision.kind === "progress") {
      const fields = progress.get(revision.entityId) ?? new Map<string, ProgressField>();
      for (const [key, value] of Object.entries(revision.fields)) {
        const previous = fields.get(key);
        const order = previous
          ? value.changedAt.localeCompare(previous.changedAt)
            || value.deviceId.localeCompare(previous.deviceId)
            || value.revisionId.localeCompare(previous.revisionId)
          : 1;
        if (order > 0) fields.set(key, value);
      }
      progress.set(revision.entityId, fields);
      continue;
    }
    const previous = winners.get(revision.entityId);
    if (!previous || compareRevisions(previous, revision) < 0) winners.set(revision.entityId, revision);
  }

  const lessons = new Map(local.lessons.map((lesson) => [lesson.id, lesson]));
  for (const [id, revision] of winners) {
    if (revision.kind === "tombstone") lessons.delete(id);
    else {
      const current = lessons.get(id);
      lessons.set(id, {
        ...revision.lesson,
        ...(current?.published ? { published: current.published } : {}),
      });
    }
  }
  for (const [lessonId, fields] of progress) {
    const lesson = lessons.get(lessonId);
    if (!lesson) continue;
    const currentIndex = fields.get("lesson:currentIndex")?.value;
    const completed = fields.get("lesson:completed")?.value;
    const pairs = lesson.pairs.map((pair) => {
      const prefix = `pair:${pair.id}:`;
      const difficult = fields.get(`${prefix}difficult`)?.value;
      const stats = fields.get(`${prefix}stats`)?.value;
      const review = fields.get(`${prefix}review`)?.value;
      const attempts = new Map((pair.attempts ?? []).map((attempt) => [attempt.id, attempt]));
      let hasAttemptEvents = false;
      for (const [key, field] of fields) {
        if (!key.startsWith(`${prefix}attempt:`)) continue;
        hasAttemptEvents = true;
        if (field.value === null) {
          const attemptId = key.slice(`${prefix}attempt:`.length);
          attempts.delete(attemptId);
          continue;
        }
        const attempt = field.value as NonNullable<typeof pair.attempts>[number];
        attempts.set(attempt.id, attempt);
      }
      const attemptList = [...attempts.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
      const attemptStats = attemptList.length
        ? {
          attempts: attemptList.reduce((sum, attempt) => sum + (attempt.count ?? 1), 0),
          best: Math.max(...attemptList.map((attempt) => attempt.best ?? attempt.score)),
          last: attemptList[attemptList.length - 1].score,
        }
        : undefined;
      const mergedStats = attemptStats
        ? { stats: attemptStats, attempts: attemptList }
        : hasAttemptEvents
          ? { stats: undefined, attempts: attemptList }
          : stats === null
            ? { stats: undefined }
            : stats
              ? { stats: stats as typeof pair.stats }
              : {};
      const diary = new Map((pair.diary ?? []).map((event) => [event.id, event]));
      let hasDiaryEvents = false;
      for (const [key, field] of fields) {
        if (!key.startsWith(`${prefix}diary:`)) continue;
        hasDiaryEvents = true;
        const eventId = key.slice(`${prefix}diary:`.length);
        if (field.value === null) {
          diary.delete(eventId);
          continue;
        }
        const event = field.value as NonNullable<typeof pair.diary>[number];
        diary.set(event.id, event);
      }
      const diaryList = [...diary.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
      return {
        ...pair,
        ...(typeof difficult === "boolean" ? { difficult } : {}),
        ...mergedStats,
        ...(hasDiaryEvents ? { diary: diaryList } : {}),
        ...(review === null ? { review: undefined } : review ? { review: review as typeof pair.review } : {}),
      };
    });
    const completions = new Map((lesson.completions ?? []).map((event) => [event.id, event]));
    let hasCompletionEvents = false;
    for (const [key, field] of fields) {
      if (!key.startsWith("lesson:completed:")) continue;
      hasCompletionEvents = true;
      const eventId = key.slice("lesson:completed:".length);
      if (field.value === null) {
        completions.delete(eventId);
        continue;
      }
      const event = field.value as NonNullable<typeof lesson.completions>[number];
      completions.set(event.id, event);
    }
    const completionList = [...completions.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    lessons.set(lessonId, {
      ...lesson,
      pairs,
      ...(Number.isInteger(currentIndex) ? { currentIndex: Math.min(Number(currentIndex), Math.max(0, pairs.length - 1)) } : {}),
      ...(typeof completed === "boolean" ? { completed } : {}),
      ...(hasCompletionEvents ? { completions: completionList } : {}),
    });
  }
  return { version: 1, lessons: [...lessons.values()] };
}

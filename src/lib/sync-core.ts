import type { Lesson, LessonStore } from "./lessons";
import { isLessonStore } from "./lessons.ts";

export type LessonRevision =
  | { formatVersion: 1; deviceId: string; entityId: string; changedAt: string; revisionId: string; kind: "lesson"; lesson: Lesson }
  | { formatVersion: 1; deviceId: string; entityId: string; changedAt: string; revisionId: string; kind: "progress"; fields: Record<string, ProgressField> }
  | { formatVersion: 1; deviceId: string; entityId: string; changedAt: string; revisionId: string; kind: "tombstone" };

export type ProgressField = { changedAt: string; deviceId: string; revisionId: string; value: unknown };
export const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export type AppliedFingerprint = { content: string; progress: string };

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function lessonContent(lesson: Lesson): Lesson {
  const pairs = lesson.pairs.map((pair) => {
    const content = { ...pair, difficult: false };
    delete content.stats;
    delete content.review;
    delete content.attempts;
    delete content.grades;
    return content;
  });
  const content = {
    ...lesson,
    currentIndex: 0,
    completed: false,
    pairs,
  };
  delete content.published;
  delete content.lastListenedAt;
  return content;
}

export function progressValues(lesson: Lesson, deviceId: string): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    "lesson:currentIndex": lesson.currentIndex,
    "lesson:completed": lesson.completed,
    ...(lesson.lastListenedAt ? { "lesson:lastListenedAt": lesson.lastListenedAt } : {}),
  };
  for (const pair of lesson.pairs) {
    fields[`pair:${pair.id}:difficult`] = pair.difficult;
    fields[`pair:${pair.id}:stats`] = pair.stats ?? null;
    fields[`pair:${pair.id}:review`] = pair.review ?? null;
    const attempts = pair.attempts?.length
      ? pair.attempts
      : pair.stats?.attempts
        ? [{
          id: `legacy:${deviceId}`,
          at: lesson.createdAt,
          score: pair.stats.last,
          count: pair.stats.attempts,
          best: pair.stats.best,
        }]
        : [];
    for (const attempt of attempts) fields[`pair:${pair.id}:attempt:${attempt.id}`] = attempt;
    for (const grade of pair.grades ?? []) fields[`pair:${pair.id}:grade:${grade.id}`] = grade;
  }
  return fields;
}

export function fingerprint(lesson: Lesson, deviceId: string): AppliedFingerprint {
  return { content: stableJson(lessonContent(lesson)), progress: stableJson(progressValues(lesson, deviceId)) };
}

export function previousFingerprint(value: string | AppliedFingerprint | undefined): AppliedFingerprint | undefined {
  if (typeof value === "string" || !value || typeof value.content !== "string" || typeof value.progress !== "string") return undefined;
  return value;
}

export type SyncMetaLike = {
  initialized: boolean;
  deviceId: string;
  lastApplied: Record<string, string | AppliedFingerprint>;
};

export function storeIsDirty(store: LessonStore, meta: SyncMetaLike | undefined): boolean {
  if (!meta?.initialized) return true;
  for (const lesson of store.lessons) {
    const applied = previousFingerprint(meta.lastApplied[lesson.id]);
    const current = fingerprint(lesson, meta.deviceId);
    if (!applied || applied.content !== current.content || applied.progress !== current.progress) return true;
  }
  return Object.keys(meta.lastApplied).some((lessonId) => !store.lessons.some((lesson) => lesson.id === lessonId));
}

export function localDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function isEodDue(lastSyncSuccessAt: number | undefined, now: number): boolean {
  if (lastSyncSuccessAt === undefined || !Number.isFinite(lastSyncSuccessAt)) return true;
  if (now <= lastSyncSuccessAt) return false;
  return localDayKey(now) > localDayKey(lastSyncSuccessAt);
}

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
    const lastListenedAt = fields.get("lesson:lastListenedAt")?.value;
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
      const grades = new Map((pair.grades ?? []).map((grade) => [grade.id, grade]));
      let hasGradeEvents = false;
      for (const [key, field] of fields) {
        if (!key.startsWith(`${prefix}grade:`)) continue;
        hasGradeEvents = true;
        const gradeId = key.slice(`${prefix}grade:`.length);
        if (field.value === null) {
          grades.delete(gradeId);
          continue;
        }
        const grade = field.value as NonNullable<typeof pair.grades>[number];
        grades.set(grade.id, grade);
      }
      const gradeList = [...grades.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
      return {
        ...pair,
        ...(typeof difficult === "boolean" ? { difficult } : {}),
        ...mergedStats,
        ...(hasGradeEvents ? { grades: gradeList } : {}),
        ...(review === null ? { review: undefined } : review ? { review: review as typeof pair.review } : {}),
      };
    });
    lessons.set(lessonId, {
      ...lesson,
      pairs,
      ...(Number.isInteger(currentIndex) ? { currentIndex: Math.min(Number(currentIndex), Math.max(0, pairs.length - 1)) } : {}),
      ...(typeof completed === "boolean" ? { completed } : {}),
      ...(typeof lastListenedAt === "string" && Number.isFinite(Date.parse(lastListenedAt)) ? { lastListenedAt } : {}),
    });
  }
  return { version: 1, lessons: [...lessons.values()] };
}

export function isRevision(value: unknown): value is LessonRevision {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<LessonRevision>;
  if (item.formatVersion !== 1 || typeof item.deviceId !== "string" || typeof item.entityId !== "string"
    || typeof item.changedAt !== "string" || !Number.isFinite(Date.parse(item.changedAt)) || typeof item.revisionId !== "string") return false;
  if (item.kind === "tombstone") return true;
  if (item.kind === "lesson") return isLessonStore({ version: 1, lessons: [(item as Extract<LessonRevision, { kind: "lesson" }>).lesson] });
  if (item.kind !== "progress" || !item.fields || typeof item.fields !== "object" || Array.isArray(item.fields)) return false;
  return Object.entries(item.fields).every(([key, raw]) => {
    if (!/^(lesson:(currentIndex|completed|lastListenedAt)|pair:.{1,200}:(difficult|stats|review)|pair:.{1,200}:attempt:.{1,200}|pair:.{1,200}:grade:.{1,200})$/.test(key) || !raw || typeof raw !== "object") return false;
    const field = raw as Partial<ProgressField>;
    if (typeof field.changedAt !== "string" || !Number.isFinite(Date.parse(field.changedAt))
      || typeof field.deviceId !== "string" || typeof field.revisionId !== "string") return false;
    if (key === "lesson:currentIndex") return Number.isInteger(field.value) && Number(field.value) >= 0;
    if (key === "lesson:lastListenedAt") return typeof field.value === "string" && field.value !== "" && Number.isFinite(Date.parse(field.value));
    if (key === "lesson:completed" || key.endsWith(":difficult")) return typeof field.value === "boolean";
    if (key.endsWith(":stats")) {
      const stats = field.value as { attempts?: unknown; best?: unknown; last?: unknown } | null;
      return stats === null || Boolean(stats && Number.isInteger(stats.attempts) && Number(stats.attempts) >= 0
        && Number.isFinite(stats.best) && Number(stats.best) >= 0 && Number(stats.best) <= 1
        && Number.isFinite(stats.last) && Number(stats.last) >= 0 && Number(stats.last) <= 1);
    }
    if (key.endsWith(":review")) {
      const review = field.value as { step?: unknown; due?: unknown } | null;
      return review === null || Boolean(review && Number.isInteger(review.step) && Number(review.step) >= 0 && Number.isFinite(review.due));
    }
    if (key.includes(":grade:")) {
      const grade = field.value as { id?: unknown; at?: unknown; ok?: unknown } | null;
      if (grade === null) return true;
      return Boolean(grade && typeof grade.id === "string" && grade.id !== "" && typeof grade.at === "string" && Number.isFinite(Date.parse(grade.at)) && typeof grade.ok === "boolean");
    }
    if (key.includes(":attempt:")) {
      const attempt = field.value as { id?: unknown; at?: unknown; score?: unknown; count?: unknown; best?: unknown } | null;
      if (attempt === null) return true;
      return Boolean(attempt && typeof attempt.id === "string" && typeof attempt.at === "string"
        && Number.isFinite(Date.parse(attempt.at)) && Number.isFinite(attempt.score)
        && Number(attempt.score) >= 0 && Number(attempt.score) <= 1
        && (attempt.count === undefined || (Number.isInteger(attempt.count) && Number(attempt.count) > 0))
        && (attempt.best === undefined || (Number.isFinite(attempt.best) && Number(attempt.best) >= 0 && Number(attempt.best) <= 1)));
    }
    return false;
  });
}

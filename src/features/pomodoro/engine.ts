// Pure pomodoro engine (ADR 0042, PO-O4): phases advance by comparing `now`
// against a stored end timestamp, never by counting ticks, so throttled
// intervals or a sleeping tab cannot drift the timer. No storage, sound or
// host calls live here; the controller adapts the transitions.

export interface PomodoroSettings {
  workMin: number;
  breakMin: number;
  sound: boolean;
  vibrate: boolean;
}

export const DEFAULT_SETTINGS: PomodoroSettings = { workMin: 25, breakMin: 5, sound: true, vibrate: false };
export const WORK_MIN = 10;
export const WORK_MAX = 50;
export const BREAK_MIN = 1;
export const BREAK_MAX = 15;
export const STEP_MIN = 5;

export type PomodoroPhase = "idle" | "work" | "break";

export interface PomodoroTimer {
  phase: PomodoroPhase;
  lessonId: string | null;
  lessonText: string;
  endsAt: number | null;
  remainingMs: number;
  paused: boolean;
  /** Lesson whose finished work session waits for the explicit mark-done
   * (PO-O6): expiry alone never marks a lesson done. */
  pendingDoneLessonId: string | null;
}

export interface CompletedSession {
  lessonId: string;
  endedAt: number;
  workMin: number;
}

export function initialTimer(): PomodoroTimer {
  return { phase: "idle", lessonId: null, lessonText: "", endsAt: null, remainingMs: 0, paused: false, pendingDoneLessonId: null };
}

const clampStep = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Stepper edits apply only while idle; a running session keeps its times. */
export function adjustWorkMin(settings: PomodoroSettings, timer: PomodoroTimer, delta: number): PomodoroSettings {
  if (timer.phase !== "idle" || timer.paused) return settings;
  return { ...settings, workMin: clampStep(settings.workMin + delta, WORK_MIN, WORK_MAX) };
}

export function adjustBreakMin(settings: PomodoroSettings, timer: PomodoroTimer, delta: number): PomodoroSettings {
  if (timer.phase !== "idle" || timer.paused) return settings;
  return { ...settings, breakMin: clampStep(settings.breakMin + delta, BREAK_MIN, BREAK_MAX) };
}

export function startWork(
  timer: PomodoroTimer,
  settings: PomodoroSettings,
  now: number,
  lesson: { id: string; text: string },
): PomodoroTimer {
  const ms = settings.workMin * 60_000;
  return {
    phase: "work",
    lessonId: lesson.id,
    lessonText: lesson.text,
    endsAt: now + ms,
    remainingMs: ms,
    paused: false,
    pendingDoneLessonId: null,
  };
}

export function pause(timer: PomodoroTimer, now: number): PomodoroTimer {
  if (timer.phase === "idle" || timer.paused || timer.endsAt === null) return timer;
  return { ...timer, endsAt: null, remainingMs: Math.max(0, timer.endsAt - now), paused: true };
}

export function resume(timer: PomodoroTimer, now: number): PomodoroTimer {
  if (!timer.paused || timer.phase === "idle") return timer;
  return { ...timer, endsAt: now + timer.remainingMs, paused: false };
}

export function resetTimer(): PomodoroTimer {
  return initialTimer();
}

export interface TickResult {
  timer: PomodoroTimer;
  completed: CompletedSession[];
  finishedWork: boolean;
  finishedBreak: boolean;
}

/** Advance by wall clock. Loops so a long sleep records the work session
 * exactly once and lands in the right phase. */
export function tick(timer: PomodoroTimer, settings: PomodoroSettings, now: number): TickResult {
  if (timer.phase === "idle" || timer.paused || timer.endsAt === null) {
    return { timer, completed: [], finishedWork: false, finishedBreak: false };
  }
  let current = timer;
  const completed: CompletedSession[] = [];
  let finishedWork = false;
  let finishedBreak = false;
  while (current.endsAt !== null && now >= current.endsAt) {
    if (current.phase === "work") {
      completed.push({ lessonId: current.lessonId ?? "", endedAt: current.endsAt, workMin: settings.workMin });
      finishedWork = true;
      const breakMs = settings.breakMin * 60_000;
      current = {
        ...current,
        phase: "break",
        endsAt: current.endsAt + breakMs,
        remainingMs: breakMs,
        pendingDoneLessonId: current.lessonId,
      };
    } else {
      finishedBreak = true;
      current = { ...initialTimer(), pendingDoneLessonId: current.pendingDoneLessonId };
      break;
    }
    if (completed.length > 2) break;
  }
  return { timer: current, completed, finishedWork, finishedBreak };
}

export function remainingMs(timer: PomodoroTimer, now: number): number {
  if (timer.phase === "idle") return 0;
  if (timer.paused || timer.endsAt === null) return Math.max(0, timer.remainingMs);
  return Math.max(0, timer.endsAt - now);
}

export function progress(timer: PomodoroTimer, settings: PomodoroSettings, now: number): number {
  if (timer.phase === "idle") return 0;
  const total = (timer.phase === "work" ? settings.workMin : settings.breakMin) * 60_000;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - remainingMs(timer, now) / total));
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

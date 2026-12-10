// Pure storage shape (ADR 0042, PO-O7, amended): one versioned key for the
// whole package. Corrupt or wrong-version data resets to defaults. The
// running timer (endsAt+phase+lesson snapshot) is persisted too so it
// survives closing the panel and reopening the app.

import { DEFAULT_SETTINGS, initialTimer, type CompletedSession, type PomodoroSettings, type PomodoroTimer } from "./engine.ts";

export const POMODORO_STORAGE_KEY = "kwantalk.pomodoro.v1";
export const POMODORO_STORAGE_VERSION = 1;
export const MAX_SESSIONS = 500;

export interface PomodoroStored {
  v: number;
  enabled: boolean;
  settings: PomodoroSettings;
  sessions: CompletedSession[];
  /** Running/paused timer snapshot; absent or null = idle. */
  timer?: PomodoroTimer | null;
}

export function defaultStored(): PomodoroStored {
  return { v: POMODORO_STORAGE_VERSION, enabled: false, settings: { ...DEFAULT_SETTINGS }, sessions: [], timer: null };
}

function isTimer(value: unknown): value is PomodoroTimer {
  if (typeof value !== "object" || value === null) return false;
  const t = value as Record<string, unknown>;
  return (
    (t.phase === "idle" || t.phase === "work" || t.phase === "break") &&
    (t.lessonId === null || typeof t.lessonId === "string") &&
    typeof t.lessonText === "string" &&
    (t.endsAt === null || typeof t.endsAt === "number") &&
    typeof t.remainingMs === "number" && typeof t.paused === "boolean" &&
    (t.pendingDoneLessonId === null || typeof t.pendingDoneLessonId === "string")
  );
}

function isSettings(value: unknown): value is PomodoroSettings {
  if (typeof value !== "object" || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.workMin === "number" && Number.isFinite(s.workMin) &&
    typeof s.breakMin === "number" && Number.isFinite(s.breakMin) &&
    typeof s.sound === "boolean" && typeof s.vibrate === "boolean"
  );
}

function isSession(value: unknown): value is CompletedSession {
  if (typeof value !== "object" || value === null) return false;
  const s = value as Record<string, unknown>;
  return typeof s.lessonId === "string" && typeof s.endedAt === "number" && typeof s.workMin === "number";
}

/** Parse raw stored JSON (or an already-parsed value). Anything corrupt,
 * the wrong version, or a bad shape resets to defaults — never throws. */
export function parseStored(raw: unknown): PomodoroStored {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { return defaultStored(); }
  }
  if (typeof value !== "object" || value === null) return defaultStored();
  const v = value as Record<string, unknown>;
  if (v.v !== POMODORO_STORAGE_VERSION) return defaultStored();
  if (!isSettings(v.settings)) return defaultStored();
  const sessions = Array.isArray(v.sessions) ? v.sessions.filter(isSession).slice(-MAX_SESSIONS) : [];
  return {
    v: POMODORO_STORAGE_VERSION,
    enabled: v.enabled === true,
    settings: v.settings,
    sessions,
    timer: isTimer(v.timer) ? v.timer : null,
  };
}

export function countSessionsFor(stored: PomodoroStored, lessonId: string | null): number {
  if (!lessonId) return 0;
  return stored.sessions.filter((s) => s.lessonId === lessonId).length;
}

/** "Xoá dữ liệu hẹn giờ" (ADR 0042 amended): stop the timer, clear all
 * sessions, reset settings to defaults — but keep `enabled` as-is and never
 * touch lessons/done state (those live outside this key). */
export function clearPomodoroData(stored: PomodoroStored): PomodoroStored {
  return { v: POMODORO_STORAGE_VERSION, enabled: stored.enabled, settings: { ...DEFAULT_SETTINGS }, sessions: [], timer: initialTimer() };
}

export function appendSessions(stored: PomodoroStored, completed: CompletedSession[]): PomodoroStored {
  if (completed.length === 0) return stored;
  return { ...stored, sessions: [...stored.sessions, ...completed].slice(-MAX_SESSIONS) };
}

// Pure storage shape (ADR 0041, PO-O7): one versioned key for the whole
// package. Corrupt or wrong-version data resets to defaults; a running
// session is never persisted (only settings + completed sessions are).

import { DEFAULT_SETTINGS, type CompletedSession, type PomodoroSettings } from "./engine.ts";

export const POMODORO_STORAGE_KEY = "kwantalk.pomodoro.v1";
export const POMODORO_STORAGE_VERSION = 1;
export const MAX_SESSIONS = 500;

export interface PomodoroStored {
  v: number;
  enabled: boolean;
  settings: PomodoroSettings;
  sessions: CompletedSession[];
}

export function defaultStored(): PomodoroStored {
  return { v: POMODORO_STORAGE_VERSION, enabled: false, settings: { ...DEFAULT_SETTINGS }, sessions: [] };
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
  };
}

export function appendSessions(stored: PomodoroStored, completed: CompletedSession[]): PomodoroStored {
  if (completed.length === 0) return stored;
  return { ...stored, sessions: [...stored.sessions, ...completed].slice(-MAX_SESSIONS) };
}

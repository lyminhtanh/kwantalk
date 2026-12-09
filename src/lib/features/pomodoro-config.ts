// Host-side Pomodoro toggle state (ADR 0042, PO-O5/O7). The core owns the
// storage key and its shape so the always-visible Settings toggle can read
// `enabled` without loading the package chunk; the package reaches data
// only through PomodoroPorts. Corrupt data resets to the off default.

export const POMODORO_KEY = "kwantalk.pomodoro.v1";
export const POMODORO_EVENT = "kwankii:pomodoro-config";

export interface PomodoroHostState {
  enabled: boolean;
}

export function readPomodoroEnabled(): boolean {
  try {
    const raw = localStorage.getItem(POMODORO_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { v?: unknown; enabled?: unknown };
    return parsed.v === 1 && parsed.enabled === true;
  } catch {
    return false;
  }
}

/** Flip only `enabled`, preserving settings/sessions written by the package. */
export function writePomodoroEnabled(enabled: boolean): void {
  try {
    const raw = localStorage.getItem(POMODORO_KEY);
    let stored: Record<string, unknown> = {};
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === "object" && parsed.v === 1) stored = parsed;
      } catch { /* corrupt stays discarded below */ }
    }
    localStorage.setItem(POMODORO_KEY, JSON.stringify({ ...stored, v: 1, enabled }));
    window.dispatchEvent(new Event(POMODORO_EVENT));
  } catch { /* storage unavailable: toggle simply does not persist */ }
}

import { normalizeSessionSize, SESSION_SIZE, type SessionSize } from "./review.ts";

const PREFS_KEY = "kwankii.practice.v1";

// ADR 0090: remember the chosen sentences-per-session on this device, same
// localStorage prefs pattern as review-schedule.ts. Absent/invalid -> 10.
export type PracticePrefs = { sessionSize: SessionSize };

export const readPracticePrefs = (): PracticePrefs => {
  try {
    const value = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<PracticePrefs> | null;
    return { sessionSize: normalizeSessionSize(value?.sessionSize) };
  } catch (error) {
    console.error("Could not read practice settings", error);
    return { sessionSize: SESSION_SIZE };
  }
};

export function writePracticePrefs(value: Partial<PracticePrefs>): void {
  try {
    const merged = { ...readPracticePrefs(), ...value };
    localStorage.setItem(PREFS_KEY, JSON.stringify({ sessionSize: normalizeSessionSize(merged.sessionSize) }));
  } catch (error) {
    console.error("Could not save practice settings", error);
    throw new Error("Không lưu được cỡ phiên ôn trên máy này.");
  }
}

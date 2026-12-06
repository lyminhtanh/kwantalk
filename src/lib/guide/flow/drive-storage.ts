import { DRIVE_STEPS, INITIAL_DRIVE, type DriveState } from "./drive-flow.ts";

export const DRIVE_STORAGE_KEY = "kwankii:guide-flow:drive";

export function loadDrive(raw: string | null): { state: DriveState; reset: boolean } {
  if (!raw) return { state: INITIAL_DRIVE, reset: false };
  try {
    const value = JSON.parse(raw) as Partial<DriveState> | null;
    const ok =
      value?.v === 1 &&
      typeof value.step === "string" && (DRIVE_STEPS as readonly string[]).includes(value.step) &&
      typeof value.enabled === "boolean" && typeof value.email === "string" &&
      typeof value.viaCloudflare === "boolean" && typeof value.error === "string";
    if (!ok) return { state: INITIAL_DRIVE, reset: true };
    return { state: { ...INITIAL_DRIVE, ...value } as DriveState, reset: false };
  } catch {
    return { state: INITIAL_DRIVE, reset: true };
  }
}

export const saveDrive = (state: DriveState) => JSON.stringify(state);

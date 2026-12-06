import { INITIAL_SETUP, STEPS, type SetupState } from "./types.ts";

export const SETUP_STORAGE_KEY = "kwankii:guide-flow:setup";

/** Read the saved position. Anything unreadable, from another version, or with an unknown step is dropped and the flow starts over. */
export function loadSetup(raw: string | null): { state: SetupState; reset: boolean } {
  if (!raw) return { state: INITIAL_SETUP, reset: false };
  try {
    const value = JSON.parse(raw) as Partial<SetupState> | null;
    const pathOk = value?.path === undefined || value.path === null || value.path === "manual" || value.path === "script";
    const deviceOk = value?.device === undefined || value.device === null || value.device === "mac" || value.device === "linux" || value.device === "windows";
    const ok =
      value?.v === 1 &&
      typeof value.step === "string" && (STEPS as readonly string[]).includes(value.step) &&
      Array.isArray(value.features) && Array.isArray(value.history) &&
      typeof value.url === "string" && typeof value.error === "string" && pathOk && deviceOk;
    // A saved "checking" cannot be resumed: the answer to that call is gone.
    if (!ok || value.step === "checking") return { state: INITIAL_SETUP, reset: true };
    // A state saved before the script path existed has no path or device yet.
    return { state: { ...(value as SetupState), path: value.path ?? null, device: value.device ?? null }, reset: false };
  } catch {
    return { state: INITIAL_SETUP, reset: true };
  }
}

export const saveSetup = (state: SetupState) => JSON.stringify(state);

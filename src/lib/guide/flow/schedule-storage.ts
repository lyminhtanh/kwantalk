import { INITIAL_SCHEDULE_FLOW, SCHEDULE_FLOW_STEPS, type ScheduleFlowState } from "./schedule-flow.ts";

export const SCHEDULE_FLOW_STORAGE_KEY = "kwankii:guide-flow:schedule";

export function loadScheduleFlow(raw: string | null): { state: ScheduleFlowState; reset: boolean } {
  if (!raw) return { state: INITIAL_SCHEDULE_FLOW, reset: false };
  try {
    const value = JSON.parse(raw) as Partial<ScheduleFlowState> | null;
    const ok =
      value?.v === 1 &&
      typeof value.step === "string" && (SCHEDULE_FLOW_STEPS as readonly string[]).includes(value.step) &&
      typeof value.enabled === "boolean" && typeof value.error === "string";
    if (!ok) return { state: INITIAL_SCHEDULE_FLOW, reset: true };
    return { state: { ...INITIAL_SCHEDULE_FLOW, ...value } as ScheduleFlowState, reset: false };
  } catch {
    return { state: INITIAL_SCHEDULE_FLOW, reset: true };
  }
}

export const saveScheduleFlow = (state: ScheduleFlowState) => JSON.stringify(state);

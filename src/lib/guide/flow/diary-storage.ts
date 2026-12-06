import { DIARY_FLOW_STEPS, INITIAL_DIARY_FLOW, type DiaryFlowState } from "./diary-flow.ts";

export const DIARY_FLOW_STORAGE_KEY = "kwankii:guide-flow:diary";

export function loadDiaryFlow(raw: string | null): { state: DiaryFlowState; reset: boolean } {
  if (!raw) return { state: INITIAL_DIARY_FLOW, reset: false };
  try {
    const value = JSON.parse(raw) as Partial<DiaryFlowState> | null;
    const ok =
      value?.v === 1 &&
      typeof value.step === "string" && (DIARY_FLOW_STEPS as readonly string[]).includes(value.step) &&
      typeof value.enabled === "boolean" && typeof value.error === "string";
    if (!ok) return { state: INITIAL_DIARY_FLOW, reset: true };
    return { state: { ...INITIAL_DIARY_FLOW, ...value } as DiaryFlowState, reset: false };
  } catch {
    return { state: INITIAL_DIARY_FLOW, reset: true };
  }
}

export const saveDiaryFlow = (state: DiaryFlowState) => JSON.stringify(state);

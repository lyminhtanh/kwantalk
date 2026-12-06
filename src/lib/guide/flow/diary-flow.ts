export const DIARY_FLOW_STEPS = ["idle", "confirm", "done"] as const;
export type DiaryFlowStep = (typeof DIARY_FLOW_STEPS)[number];

export type DiaryFlowState = {
  v: 1;
  step: DiaryFlowStep;
  enabled: boolean;
  error: string;
};

export type DiaryFlowEvent =
  | { type: "START" }
  | { type: "TOGGLE" }
  | { type: "CANCEL" };

export type DiaryFlowServices = {
  isEnabled: () => boolean;
  setEnabled: (on: boolean) => void;
};

export const INITIAL_DIARY_FLOW: DiaryFlowState = { v: 1, step: "idle", enabled: false, error: "" };

export async function runDiaryFlow(state: DiaryFlowState, event: DiaryFlowEvent, services: DiaryFlowServices): Promise<DiaryFlowState> {
  switch (event.type) {
    case "START":
      return { ...INITIAL_DIARY_FLOW, step: "confirm", enabled: services.isEnabled() };
    case "TOGGLE": {
      if (state.step !== "confirm") return state;
      try {
        const next = !state.enabled;
        services.setEnabled(next);
        return { ...state, step: "done", enabled: next, error: "" };
      } catch (error) {
        console.error("Diary flow failed", error);
        return { ...state, error: "Không lưu được cài đặt này trên máy." };
      }
    }
    case "CANCEL":
      return INITIAL_DIARY_FLOW;
  }
}

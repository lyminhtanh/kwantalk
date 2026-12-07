export const SCHEDULE_FLOW_STEPS = ["idle", "confirm", "done"] as const;
export type ScheduleFlowStep = (typeof SCHEDULE_FLOW_STEPS)[number];

export type ScheduleFlowState = {
  v: 1;
  step: ScheduleFlowStep;
  enabled: boolean;
  error: string;
};

export type ScheduleFlowEvent =
  | { type: "START" }
  | { type: "TOGGLE" }
  | { type: "CANCEL" };

export type ScheduleFlowServices = {
  isEnabled: () => boolean;
  setEnabled: (on: boolean) => void;
};

export const INITIAL_SCHEDULE_FLOW: ScheduleFlowState = { v: 1, step: "idle", enabled: false, error: "" };

export async function runScheduleFlow(state: ScheduleFlowState, event: ScheduleFlowEvent, services: ScheduleFlowServices): Promise<ScheduleFlowState> {
  switch (event.type) {
    case "START":
      return { ...INITIAL_SCHEDULE_FLOW, step: "confirm", enabled: services.isEnabled() };
    case "TOGGLE": {
      if (state.step !== "confirm") return state;
      try {
        const next = !state.enabled;
        services.setEnabled(next);
        return { ...state, step: "done", enabled: next, error: "" };
      } catch (error) {
        console.error("Schedule flow failed", error);
        return { ...state, error: "Không lưu được cài đặt này trên máy." };
      }
    }
    case "CANCEL":
      return INITIAL_SCHEDULE_FLOW;
  }
}

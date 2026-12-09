export type SyncTriggerKind = "manual" | "grant" | "eod";
export type TriggerReason = "hydrate" | "foreground" | "store" | "interval" | "online";

export type TriggerState = {
  inProgress: boolean;
  eodPending: boolean;
  pendingRun: boolean;
  eodDueDuringRun: boolean;
};

export const initialTriggerState: TriggerState = {
  inProgress: false,
  eodPending: false,
  pendingRun: false,
  eodDueDuringRun: false,
};

export type TriggerEvent =
  | { type: "evaluate"; reason: TriggerReason; eodDue: boolean; online: boolean }
  | { type: "request"; trigger: SyncTriggerKind }
  | { type: "run-started" }
  | { type: "run-finished"; changedDuring: boolean }
  | { type: "sync-succeeded" }
  | { type: "sync-failed"; trigger: SyncTriggerKind; drive: boolean }
  | { type: "backend-disabled" };

export type TriggerAction =
  | { kind: "none"; state: TriggerState }
  | { kind: "sync-eod"; state: TriggerState }
  | { kind: "start"; trigger: SyncTriggerKind; state: TriggerState }
  | { kind: "coalesce"; state: TriggerState }
  | { kind: "rerun"; state: TriggerState }
  | { kind: "mark-eod-pending"; state: TriggerState }
  | { kind: "clear-eod-pending"; state: TriggerState };

/** Pure Drive activation policy (ADR 0036): decideTrigger(event,state)->action. Browser/transport adapters live outside. */
export function decideTrigger(event: TriggerEvent, state: TriggerState): TriggerAction {
  switch (event.type) {
    case "evaluate": {
      if (!event.eodDue) {
        return state.eodPending
          ? { kind: "clear-eod-pending", state: { ...state, eodPending: false } }
          : { kind: "none", state };
      }
      if (state.inProgress) {
        // Deferred hydrate eval must not schedule a bù run behind grant/manual (PO-D7); others coalesce.
        if (event.reason !== "hydrate") {
          return { kind: "coalesce", state: { ...state, eodDueDuringRun: true } };
        }
        return { kind: "none", state };
      }
      if (!event.online) {
        return { kind: "mark-eod-pending", state: { ...state, eodPending: true } };
      }
      if (state.eodPending && event.reason !== "online" && event.reason !== "hydrate") {
        return { kind: "none", state };
      }
      return { kind: "sync-eod", state };
    }
    case "request": {
      if (state.inProgress) return { kind: "coalesce", state: { ...state, pendingRun: true } };
      return { kind: "start", trigger: event.trigger, state: { ...state, inProgress: true } };
    }
    case "run-started":
      return { kind: "none", state: { ...state, inProgress: true } };
    case "run-finished": {
      const needsRerun = state.pendingRun || state.eodDueDuringRun || event.changedDuring;
      const cleared: TriggerState = { ...state, inProgress: false, pendingRun: false, eodDueDuringRun: false };
      return needsRerun ? { kind: "rerun", state: cleared } : { kind: "none", state: cleared };
    }
    case "sync-succeeded":
      return state.eodPending
        ? { kind: "clear-eod-pending", state: { ...state, eodPending: false } }
        : { kind: "none", state };
    case "sync-failed":
      if (event.trigger === "eod" && event.drive) {
        return { kind: "mark-eod-pending", state: { ...state, eodPending: true } };
      }
      return { kind: "none", state };
    case "backend-disabled":
      return { kind: "clear-eod-pending", state: { ...state, eodPending: false } };
  }
}

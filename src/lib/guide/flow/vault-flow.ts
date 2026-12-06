/** Ngăn bài (vaults) are turned on and off here, through the assistant, so the interface stays clean (ADR 0020). */

export const VAULT_STEPS = ["idle", "confirm", "done"] as const;
export type VaultStep = (typeof VAULT_STEPS)[number];

export type VaultState = {
  v: 1;
  step: VaultStep;
  /** Whether vaults are on right now, read when the flow starts. */
  enabled: boolean;
  error: string;
};

export type VaultEvent =
  | { type: "START" }
  | { type: "TOGGLE" }
  | { type: "CANCEL" };

/** Everything that touches the device. The flow calls these only after the learner taps; tests replace them. */
export type VaultServices = {
  isEnabled: () => boolean;
  setEnabled: (on: boolean) => void;
};

export const INITIAL_VAULT: VaultState = { v: 1, step: "idle", enabled: false, error: "" };

export async function runVault(state: VaultState, event: VaultEvent, services: VaultServices): Promise<VaultState> {
  switch (event.type) {
    case "START":
      return { ...INITIAL_VAULT, step: "confirm", enabled: services.isEnabled() };
    case "TOGGLE": {
      if (state.step !== "confirm") return state;
      try {
        const next = !state.enabled;
        services.setEnabled(next);
        return { ...state, step: "done", enabled: next, error: "" };
      } catch (error) {
        console.error("Vault flow failed", error);
        return { ...state, error: "Không lưu được cài đặt này trên máy." };
      }
    }
    case "CANCEL":
      return INITIAL_VAULT;
  }
}

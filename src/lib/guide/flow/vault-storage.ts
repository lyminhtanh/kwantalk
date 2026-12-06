import { VAULT_STEPS, INITIAL_VAULT, type VaultState } from "./vault-flow.ts";

export const VAULT_STORAGE_KEY = "kwankii:guide-flow:vault";

/** Read the saved position. Anything unreadable or from another version starts over. */
export function loadVault(raw: string | null): { state: VaultState; reset: boolean } {
  if (!raw) return { state: INITIAL_VAULT, reset: false };
  try {
    const value = JSON.parse(raw) as Partial<VaultState> | null;
    const ok =
      value?.v === 1 &&
      typeof value.step === "string" && (VAULT_STEPS as readonly string[]).includes(value.step) &&
      typeof value.enabled === "boolean" && typeof value.error === "string";
    if (!ok) return { state: INITIAL_VAULT, reset: true };
    return { state: { ...INITIAL_VAULT, ...value } as VaultState, reset: false };
  } catch {
    return { state: INITIAL_VAULT, reset: true };
  }
}

export const saveVault = (state: VaultState) => JSON.stringify(state);

import { lessonLangPair, pairKey, sameLangPair, type LangPair, type Lesson } from "./lessons.ts";

/** Vaults (Ngăn bài) are an advanced feature turned on through the assistant, never from Settings (ADR 0020). */
export const VAULTS_PREFS_KEY = "kwankii.vaults.v1";
export const VAULT_SELECTED_KEY = "kwankii.vault-selected.v1";
export const VAULTS_EVENT = "kwankii:vault-preferences";

export type VaultPrefs = { enabled: boolean };

export function readVaultPrefs(): VaultPrefs {
  try {
    const value = JSON.parse(localStorage.getItem(VAULTS_PREFS_KEY) ?? "null") as Partial<VaultPrefs> | null;
    return { enabled: value?.enabled === true };
  } catch (error) {
    console.error("Could not read vault settings", error);
    return { enabled: false };
  }
}

export function writeVaultPrefs(prefs: VaultPrefs): void {
  try {
    localStorage.setItem(VAULTS_PREFS_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new Event(VAULTS_EVENT));
  } catch (error) {
    console.error("Could not save vault settings", error);
  }
}

/** The selected Ngăn bài key ("practice|meaning"), or "all" for every Bài together. */
export function readVaultSelected(): string {
  try {
    const value = localStorage.getItem(VAULT_SELECTED_KEY);
    return value && (value === "all" || /^[a-z]{2}\|[a-z]{2}$/.test(value)) ? value : "all";
  } catch (error) {
    console.error("Could not read the selected vault", error);
    return "all";
  }
}

export function writeVaultSelected(key: string): void {
  try {
    localStorage.setItem(VAULT_SELECTED_KEY, key);
    window.dispatchEvent(new Event(VAULTS_EVENT));
  } catch (error) {
    console.error("Could not save the selected vault", error);
  }
}

/** Every language pair present in the library, the historical English–Vietnamese pair first. */
export function vaultPairsOf(lessons: readonly Lesson[]): LangPair[] {
  const pairs: LangPair[] = [];
  for (const lesson of lessons) {
    const pair = lessonLangPair(lesson);
    if (!pairs.some((item) => sameLangPair(item, pair))) pairs.push(pair);
  }
  return pairs.sort((a, b) => Number(pairKey(b) === "en|vi") - Number(pairKey(a) === "en|vi"));
}

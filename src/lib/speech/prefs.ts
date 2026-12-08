import { langBase } from "./engine.ts";

const KEY = "kwankii.voices.v1";
export type VoicePrefs = Record<string, string>;

export function readVoicePrefs(): VoicePrefs {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === "string")) as VoicePrefs;
  } catch (error) {
    console.error("Could not read voice preferences", error);
    return {};
  }
}

export function writeVoicePrefs(prefs: VoicePrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch (error) {
    console.error("Could not save voice preferences", error);
  }
}

export const voiceKey = langBase;

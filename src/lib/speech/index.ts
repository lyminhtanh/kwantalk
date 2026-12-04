import { browserEngine } from "./browser";
import { cloudEngine } from "./cloud";
import { SpeechEngine } from "./engine";

/** Fallback order. The browser engine stays last so playback always has a voice. */
export const ENGINES: readonly SpeechEngine[] = [cloudEngine, browserEngine];
export * from "./engine";
export * from "./prefs";
export * from "./cloud";

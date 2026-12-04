import { browserEngine } from "./browser";
import { SpeechEngine } from "./engine";

/** Fallback order. The browser engine stays last so playback always has a voice. */
export const ENGINES: readonly SpeechEngine[] = [browserEngine];
export * from "./engine";
export * from "./prefs";

import { browserEngine } from "./browser.ts";
import type { SpeechEngine } from "./engine.ts";

/** Dispatched whenever the registered engine list changes (package load/dispose). */
export const SPEECH_ENGINES_EVENT = "kwankii:speech-engines";

/**
 * Fallback order, resolved from the feature registry (ADR 0040): starts as
 * the browser engine alone so playback always has a voice synchronously, and
 * a loaded package registers its engine ahead of the browser engine.
 */
export const ENGINES: SpeechEngine[] = [browserEngine];

function announceEngines() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SPEECH_ENGINES_EVENT));
}

/** Insert before the browser engine so the browser stays the last fallback. */
export function registerEngine(engine: SpeechEngine): void {
  const existing = ENGINES.findIndex((item) => item.id === engine.id);
  if (existing >= 0) ENGINES[existing] = engine;
  else {
    const browserIndex = ENGINES.findIndex((item) => item.id === browserEngine.id);
    if (browserIndex >= 0) ENGINES.splice(browserIndex, 0, engine);
    else ENGINES.push(engine);
  }
  announceEngines();
}

export function unregisterEngine(engineId: string): void {
  const index = ENGINES.findIndex((item) => item.id === engineId);
  if (index < 0) return;
  ENGINES.splice(index, 1);
  announceEngines();
}

export * from "./engine.ts";
export { loadVoices } from "./browser.ts";
export * from "./prefs.ts";
export * from "./cloud.ts";

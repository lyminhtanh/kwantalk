import { browserTranscriber } from "./browser.ts";
import type { Transcriber } from "./engine.ts";

/** Transcribers in preference order. A Whisper engine can be appended here later. */
export const TRANSCRIBERS: readonly Transcriber[] = [browserTranscriber];
export * from "./engine.ts";

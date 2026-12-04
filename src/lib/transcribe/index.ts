import { browserTranscriber } from "./browser";
import { Transcriber } from "./engine";

/** Transcribers in preference order. A Whisper engine can be appended here later. */
export const TRANSCRIBERS: readonly Transcriber[] = [browserTranscriber];
export * from "./engine";

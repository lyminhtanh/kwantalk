/** A source of spoken audio. The app depends on this interface, never on a concrete engine. */
export type SpeakOptions = { lang: string; voiceId?: string; rate: number };
export type VoiceInfo = { id: string; name: string; lang: string };

export interface SpeechEngine {
  readonly id: string;
  readonly label: string;
  supports(lang: string): boolean;
  listVoices(lang: string): Promise<VoiceInfo[]>;
  speak(text: string, options: SpeakOptions): Promise<void>;
  cancel(): void;
}

export const langBase = (lang: string) => lang.split("-")[0].toLowerCase();

/**
 * Thrown when a sentence is not stored and the Worker cannot be asked. Playback
 * quietly uses the next engine. Lives in this shared core contract module so the
 * lazy cloud-voice package and the core recognize the same class (PO-C2, ADR 0040).
 */
export class ClipMissError extends Error {
  constructor() {
    super("no stored clip and no worker");
  }
}

export type PrefetchResult = { total: number; fetched: number; alreadyStored: number; stoppedBy: "quota" | "error" | "cancelled" | "offline" | null };

/**
 * Try each engine that supports the language, in order. The last error is thrown
 * when all fail. `shouldContinue` stops the chain after a cancel, so stopping
 * playback never starts the next engine.
 */
export async function speakWithFallback(
  engines: readonly SpeechEngine[],
  text: string,
  options: SpeakOptions,
  shouldContinue: () => boolean = () => true,
  onFallback?: (failed: SpeechEngine, next: SpeechEngine, error: unknown) => void,
): Promise<void> {
  // A supports() that throws (broken headless backend probing, ADR 0157) counts
  // as "unsupported" for that engine — it must never abort the whole chain.
  const usable = engines.filter((engine) => {
    try {
      return engine.supports(options.lang);
    } catch {
      return false;
    }
  });
  let lastError: unknown = new Error(`No speech engine supports ${options.lang}`);
  for (let index = 0; index < usable.length; index += 1) {
    try {
      await usable[index].speak(text, options);
      return;
    } catch (error) {
      lastError = error;
      if (!shouldContinue()) throw error;
      if (index + 1 < usable.length) {
        try {
          onFallback?.(usable[index], usable[index + 1], error);
        } catch {
          // A notification callback must not abort the fallback chain (ADR 0157).
        }
      }
    }
  }
  throw lastError;
}

/**
 * Speak all chunks of ONE step with one pinned engine (cold-start fix): the
 * engine list is snapshotted and the engine that succeeds on the first chunk
 * stays pinned for the rest, so a package registering mid-step (first play
 * after library tap) cannot switch voice mid-sentence. If the pinned engine
 * fails mid-step, the next engine takes over from the failed chunk and is
 * pinned for the remainder.
 */
export async function speakChunksPinned(
  engines: readonly SpeechEngine[],
  chunks: readonly string[],
  options: SpeakOptions,
  shouldContinue: () => boolean = () => true,
  onFallback?: (failed: SpeechEngine, next: SpeechEngine, error: unknown) => void,
): Promise<void> {
  const usable = engines.filter((engine) => {
    try { return engine.supports(options.lang); } catch { return false; }
  });
  let pinned = 0;
  for (let ci = 0; ci < chunks.length; ci += 1) {
    let lastError: unknown = new Error(`No speech engine supports ${options.lang}`);
    let spoken = false;
    for (let ei = pinned; ei < usable.length; ei += 1) {
      try {
        await usable[ei].speak(chunks[ci], options);
        pinned = ei;
        spoken = true;
        break;
      } catch (error) {
        lastError = error;
        if (!shouldContinue()) throw error;
        if (ei + 1 < usable.length) {
          try { onFallback?.(usable[ei], usable[ei + 1], error); } catch { /* see speakWithFallback */ }
        }
      }
    }
    if (!spoken) throw lastError;
  }
}

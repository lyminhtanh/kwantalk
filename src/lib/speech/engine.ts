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

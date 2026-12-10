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
 * Gate for the "using a backup voice" notice (ADR 0087): returns true only for
 * the first fallback of each failed→next pair, so a long playback session that
 * keeps falling back sentence after sentence gets one notice, not one per chunk.
 */
export function createFallbackNoticeGate(): (failedId: string, nextId: string) => boolean {
  const seen = new Set<string>();
  return (failedId, nextId) => {
    const key = `${failedId}->${nextId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
}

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
  const usable = engines.filter((engine) => engine.supports(options.lang));
  let lastError: unknown = new Error(`No speech engine supports ${options.lang}`);
  for (let index = 0; index < usable.length; index += 1) {
    try {
      await usable[index].speak(text, options);
      return;
    } catch (error) {
      lastError = error;
      if (!shouldContinue()) throw error;
      if (index + 1 < usable.length) onFallback?.(usable[index], usable[index + 1], error);
    }
  }
  throw lastError;
}

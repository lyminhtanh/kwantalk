import { langBase } from "./engine.ts";
import type { SpeakOptions, SpeechEngine, VoiceInfo } from "./engine.ts";

const PREFIX = "browser:";

/** Chrome Android often reports no voices on the first call; `voiceschanged` may need a few seconds (ADR 0085). */
export const VOICES_WAIT_MS = 3000;

/**
 * Pick the voice to speak with: the stored voiceURI when it still exists on
 * this device, otherwise a same-language voice (exact lang first, then the
 * language base). A voiceURI saved on another device/session must not be
 * treated as a broken engine (ADR 0085).
 */
export function pickBrowserVoice<T extends { voiceURI: string; name: string; lang: string }>(
  voices: readonly T[],
  voiceId: string | undefined,
  lang: string,
): T | undefined {
  const exact = voiceId?.startsWith(PREFIX) ? voices.find((voice) => voice.voiceURI === voiceId.slice(PREFIX.length)) : undefined;
  if (exact && langBase(exact.lang) === langBase(lang)) return exact;
  // No (usable) stored choice: still return a same-language voice. A lang-only
  // utterance with no voice assigned is silently dropped or mis-voiced by
  // cold-start Chrome (first play from Library) -- the first-prompt-mute defect.
  return (
    voices.find((voice) => voice.lang.toLowerCase() === lang.toLowerCase()) ??
    voices.find((voice) => langBase(voice.lang) === langBase(lang))
  );
}

/**
 * Chrome Android can hang a long utterance silently -- no `onend`, no
 * `onerror`. Give the utterance its expected spoken time (about 150 words a
 * minute at rate 1) plus a generous grace, capped so a hang becomes a normal
 * engine failure the fallback chain can downgrade from (ADR 0085).
 */
export function utteranceWatchdogMs(text: string, rate: number): number {
  const words = Math.max(1, text.trim().split(/\s+/).length);
  const spokenMs = (words / (150 * Math.max(0.1, rate))) * 60_000;
  return Math.min(60_000, Math.max(12_000, spokenMs + 8_000));
}

type VoiceSource = Pick<SpeechSynthesis, "getVoices" | "addEventListener" | "removeEventListener">;

/**
 * A successful voice wait is cached per synth for the session (ADR 0087):
 * playback speaks chunk-by-chunk, and re-waiting up to 3 s before every
 * utterance would stack silence into continuous listening. Empty results
 * are not cached, so a later call may wait again.
 */
const loadedVoices = new WeakMap<VoiceSource, SpeechSynthesisVoice[]>();

/** A broken/headless speech backend can throw synchronously from getVoices (ADR 0157); treat that as "no voices", never as a crash. */
function safeGetVoices(synth: VoiceSource): SpeechSynthesisVoice[] {
  try {
    return synth.getVoices() ?? [];
  } catch {
    return [];
  }
}

/** Resolve with the voices once any exist, or with whatever is there when the wait expires. */
export function loadVoices(synth: VoiceSource, timeoutMs: number = VOICES_WAIT_MS): Promise<SpeechSynthesisVoice[]> {
  // A cloud request can outlast the initial English-only voice list.
  const now = safeGetVoices(synth);
  const cached = loadedVoices.get(synth);
  if (!now.length && cached?.length) return Promise.resolve(cached);
  const wait = now.length
    ? Promise.resolve(now)
    : new Promise<SpeechSynthesisVoice[]>((resolve) => {
        const timer = window.setTimeout(() => done(), timeoutMs);
        const done = () => {
          window.clearTimeout(timer);
          try {
            synth.removeEventListener?.("voiceschanged", done);
          } catch {
            // A throwing backend must not stop the promise from settling (ADR 0157).
          }
          resolve(safeGetVoices(synth));
        };
        try {
          synth.addEventListener?.("voiceschanged", done);
        } catch {
          // No event source: the timeout above still settles the wait.
        }
      });
  return wait.then((voices) => {
    if (voices.length) loadedVoices.set(synth, voices);
    return voices;
  });
}

/** The browser's built-in speech synthesis. Always the last engine in every fallback list. */
export const browserEngine: SpeechEngine = {
  id: "browser",
  label: "Giọng của trình duyệt",
  // Merely touching window.speechSynthesis can throw in a broken headless backend (ADR 0157).
  supports: () => {
    try {
      return typeof window !== "undefined" && "speechSynthesis" in window;
    } catch {
      return false;
    }
  },
  async listVoices(lang: string): Promise<VoiceInfo[]> {
    if (!this.supports(lang)) return [];
    const base = langBase(lang);
    const voices = (await loadVoices(window.speechSynthesis)).filter((voice) => langBase(voice.lang) === base);
    return voices
      .sort((a, b) => Number(b.lang === lang) - Number(a.lang === lang) || a.name.localeCompare(b.name))
      .map((voice) => ({ id: `${PREFIX}${voice.voiceURI}`, name: voice.name, lang: voice.lang }));
  },
  async speak(text: string, options: SpeakOptions): Promise<void> {
    const synth = window.speechSynthesis;
    // Wait for voices before judging the engine: an empty first getVoices()
    // is normal on Chrome Android and must not fail (or voiceless-speak) yet.
    const voices = await loadVoices(synth);
    const voice = pickBrowserVoice(voices, options.voiceId, options.lang);
    const play = (selected?: SpeechSynthesisVoice): Promise<void> => new Promise((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = options.lang;
      utterance.rate = options.rate;
      if (selected) utterance.voice = selected;
      let started = false;
      utterance.onstart = () => { started = true; };
      let settled = false;
      const settle = (finish: () => void) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(watchdog);
        finish();
      };
      const watchdog = window.setTimeout(() => {
        settle(() => {
          try {
            synth.cancel();
          } catch {
            // Cancel is best-effort; the timeout failure is what matters (ADR 0157).
          }
          reject(new Error("speech timed out"));
        });
      }, utteranceWatchdogMs(text, options.rate));
      utterance.onend = () => settle(resolve);
      utterance.onerror = (event) => settle(() => {
        // A listed voice can be unavailable. Keep lang and let the OS choose once.
        if (selected && !started && ["voice-unavailable", "language-unavailable", "synthesis-failed", "network"].includes(event?.error)) {
          resolve(play());
          return;
        }
        reject(new Error(event?.error ? `speech failed: ${event.error}` : "speech failed"));
      });
      // A synchronous throw here (broken headless backend, ADR 0157) becomes a
      // normal engine failure the fallback chain downgrades from.
      try {
        // Chrome can leave synthesis paused after cancel()/a long idle queue;
        // speaking while paused queues silently (first play from Library = mute).
        synth.resume?.();
      } catch { /* resume is best-effort */ }
      try {
        synth.speak(utterance);
      } catch (error) {
        settle(() => reject(error instanceof Error ? error : new Error("speech failed")));
      }
    });
    return play(voice);
  },
  cancel() {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Best-effort stop; a throwing backend must not break the caller (ADR 0157).
    }
  },
};

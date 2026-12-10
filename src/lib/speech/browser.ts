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
  if (!voiceId?.startsWith(PREFIX)) return undefined;
  const exact = voices.find((voice) => voice.voiceURI === voiceId.slice(PREFIX.length));
  if (exact) return exact;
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
 * Successful voice waits are cached per synth for the session (ADR 0087):
 * playback speaks chunk-by-chunk, and re-waiting up to 3s before every
 * utterance would stack silence into continuous listening. Concurrent and
 * later `speak()` calls reuse the resolved list. An empty-timeout result is
 * NOT cached, so a later call may wait again once voices might have arrived.
 */
const voicesWaitCache = new WeakMap<VoiceSource, Promise<SpeechSynthesisVoice[]>>();

/** Resolve with the voices once any exist, or with whatever is there when the wait expires. */
export function loadVoices(synth: VoiceSource, timeoutMs: number = VOICES_WAIT_MS): Promise<SpeechSynthesisVoice[]> {
  const cached = voicesWaitCache.get(synth);
  if (cached) return cached;
  const now = synth.getVoices();
  if (now.length) {
    const resolved = Promise.resolve(now);
    voicesWaitCache.set(synth, resolved);
    return resolved;
  }
  const pending = new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const timer = window.setTimeout(() => done(), timeoutMs);
    const done = () => {
      window.clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", done);
      resolve(synth.getVoices());
    };
    synth.addEventListener?.("voiceschanged", done);
  });
  voicesWaitCache.set(synth, pending);
  // Evict empty results only, so the next speak() can wait again (ADR 0087).
  void pending.then((voices) => {
    if (!voices.length && voicesWaitCache.get(synth) === pending) voicesWaitCache.delete(synth);
  });
  return pending;
}

/** The browser's built-in speech synthesis. Always the last engine in every fallback list. */
export const browserEngine: SpeechEngine = {
  id: "browser",
  label: "Giọng của trình duyệt",
  supports: () => typeof window !== "undefined" && "speechSynthesis" in window,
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
    return new Promise((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = options.lang;
      utterance.rate = options.rate;
      const voice = pickBrowserVoice(voices, options.voiceId, options.lang);
      if (voice) utterance.voice = voice;
      let settled = false;
      const settle = (finish: () => void) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(watchdog);
        finish();
      };
      const watchdog = window.setTimeout(() => {
        settle(() => {
          synth.cancel();
          reject(new Error("speech timed out"));
        });
      }, utteranceWatchdogMs(text, options.rate));
      utterance.onend = () => settle(resolve);
      utterance.onerror = (event) => settle(() => reject(new Error(event?.error ? `speech failed: ${event.error}` : "speech failed")));
      synth.speak(utterance);
    });
  },
  cancel() {
    window.speechSynthesis?.cancel();
  },
};

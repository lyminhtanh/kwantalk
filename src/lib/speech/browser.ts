import { langBase } from "./engine.ts";
import type { SpeakOptions, SpeechEngine, VoiceInfo } from "./engine.ts";

const PREFIX = "browser:";

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener?.("voiceschanged", done);
      resolve(synth.getVoices());
    };
    synth.addEventListener?.("voiceschanged", done);
    window.setTimeout(done, 1500);
  });
}

/** The browser's built-in speech synthesis. Always the last engine in every fallback list. */
export const browserEngine: SpeechEngine = {
  id: "browser",
  label: "Giọng của trình duyệt",
  supports: () => typeof window !== "undefined" && "speechSynthesis" in window,
  async listVoices(lang: string): Promise<VoiceInfo[]> {
    if (!this.supports(lang)) return [];
    const base = langBase(lang);
    const voices = (await loadVoices()).filter((voice) => langBase(voice.lang) === base);
    return voices
      .sort((a, b) => Number(b.lang === lang) - Number(a.lang === lang) || a.name.localeCompare(b.name))
      .map((voice) => ({ id: `${PREFIX}${voice.voiceURI}`, name: voice.name, lang: voice.lang }));
  },
  speak(text: string, options: SpeakOptions): Promise<void> {
    return new Promise((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = options.lang;
      utterance.rate = options.rate;
      if (options.voiceId?.startsWith(PREFIX)) {
        const uri = options.voiceId.slice(PREFIX.length);
        const voice = window.speechSynthesis.getVoices().find((item) => item.voiceURI === uri);
        if (voice) utterance.voice = voice;
      }
      utterance.onend = () => resolve();
      utterance.onerror = () => reject(new Error("speech failed"));
      window.speechSynthesis.speak(utterance);
    });
  },
  cancel() {
    window.speechSynthesis?.cancel();
  },
};

// Edge-voice engine: neural voices for every language through the learner's
// own Worker (/tts?engine=edge). Clips are cached on device (voice-cache) and
// play offline or with the screen locked. Edge TTS is an unofficial Microsoft
// Edge service (no key, no cost) and may be blocked from Cloudflare IPs; the
// fallback chain quietly moves to the next engine on failure (ADR 0085/0087).
import type { FeaturePorts } from "../../lib/features/ports";
import { ClipMissError, langBase, type PrefetchResult, type SpeakOptions, type SpeechEngine, type VoiceInfo } from "../../lib/speech/engine";

const PREFIX = "edge:";
// A small, neutral default voice per language. The learner can override with
// any edge-tts voice name stored as the voiceId for that language.
const DEFAULT_VOICE_BY_LANG: Record<string, string> = {
  vi: "vi-VN-HoaiMyNeural",
  en: "en-US-AriaNeural",
};

class EdgeVoiceError extends Error {
  constructor(public status: number) {
    super(`edge voice failed: ${status}`);
  }
}

type CloudConfig = ReturnType<FeaturePorts["config"]["get"]>;

const usable = (ports: FeaturePorts, config: CloudConfig) =>
  config.enabled && Boolean(ports.config.workerOrigin()) && config.key.length > 0;

const speakerOf = (lang: string, voiceId?: string) => {
  if (typeof voiceId === "string" && voiceId.startsWith(PREFIX)) return voiceId.slice(PREFIX.length);
  if (typeof voiceId === "string" && voiceId) return voiceId;
  return DEFAULT_VOICE_BY_LANG[langBase(lang)] ?? DEFAULT_VOICE_BY_LANG.vi;
};

async function requestAudio(
  ports: FeaturePorts,
  config: CloudConfig,
  text: string,
  lang: string,
  speaker: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const url = new URL(`${ports.config.workerOrigin()}/tts`);
  url.searchParams.set("engine", "edge");
  url.searchParams.set("lang", lang);
  const response = await fetch(url.toString(), {
    method: "POST",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, speaker }),
    signal,
  });
  if (!response.ok) throw new EdgeVoiceError(response.status);
  return response.blob();
}

async function fetchAudio(
  ports: FeaturePorts,
  config: CloudConfig,
  text: string,
  lang: string,
  speaker: string,
  signal: AbortSignal,
): Promise<Blob> {
  const { clipStore } = ports;
  const key = clipStore.clipKey(speaker, text, lang);
  if (config.storeClips && clipStore.hasStorage()) {
    try {
      const hit = await clipStore.find(text, [speaker], lang);
      if (hit) return hit;
    } catch (error) {
      console.error("Could not read the voice cache", error);
    }
  }
  if (!usable(ports, config)) throw new ClipMissError();
  const blob = await requestAudio(ports, config, text, lang, speaker, signal);
  if (config.storeClips && clipStore.hasStorage()) {
    clipStore.put(key, blob).catch((error: unknown) => console.error("Could not store the voice clip", error));
  }
  return blob;
}

/**
 * Fetches and stores the audio for sentences that are not stored yet. Stops at
 * the first error so the learner can continue later. The same sentence is only
 * fetched once per language.
 */
export async function prefetchSentences(
  ports: FeaturePorts,
  sentences: string[],
  lang: string,
  speakerId: string | undefined,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<PrefetchResult> {
  const config = ports.config.get();
  if (!usable(ports, config) || !config.storeClips || !ports.clipStore.hasStorage()) throw new Error("edge voice storage is off");
  const speaker = speakerOf(lang, speakerId);
  const unique = [...new Map(sentences.map((text) => [ports.clipStore.clipKey(speaker, text.trim(), lang), text.trim()])).entries()].filter(([, text]) => text);
  const result: PrefetchResult = { total: unique.length, fetched: 0, alreadyStored: 0, stoppedBy: null };
  onProgress(0, unique.length);
  for (const [index, [key, text]] of unique.entries()) {
    if (signal?.aborted) return { ...result, stoppedBy: "cancelled" };
    if (!(await ports.clipStore.hasStorage())) return { ...result, stoppedBy: "offline" };
    try {
      if (await ports.clipStore.has(key)) {
        result.alreadyStored += 1;
      } else {
        await ports.clipStore.put(key, await requestAudio(ports, config, text, lang, speaker, signal));
        result.fetched += 1;
      }
    } catch (error) {
      if (signal?.aborted) return { ...result, stoppedBy: "cancelled" };
      console.error("Edge voice prefetch stopped", error);
      return { ...result, stoppedBy: error instanceof EdgeVoiceError && error.status === 429 ? "quota" : "error" };
    }
    onProgress(index + 1, unique.length);
  }
  return result;
}

const speakerVoice = (lang: string, name: string): VoiceInfo => ({ id: `${PREFIX}${name}`, name, lang });

export function createEdgeVoiceEngine(ports: FeaturePorts): SpeechEngine {
  let controller: AbortController | null = null;
  let audio: HTMLAudioElement | null = null;
  let rejectCurrent: ((error: Error) => void) | null = null;

  const engine: SpeechEngine = {
    id: "edge-voice",
    label: "Giọng đọc cho mọi ngôn ngữ",
    supports: (lang) => {
      const config = ports.config.get();
      return usable(ports, config) || (config.storeClips && ports.clipStore.hasStorage());
    },
    listVoices: async (lang: string): Promise<VoiceInfo[]> => {
      if (!engine.supports(lang)) return [];
      const config = ports.config.get();
      const voices: VoiceInfo[] = [];
      try {
        if (usable(ports, config)) {
          const def = DEFAULT_VOICE_BY_LANG[langBase(lang)];
          if (def) voices.push(speakerVoice(lang, def));
        } else if (config.storeClips && await ports.clipStore.hasAny()) {
          const stored = await ports.clipStore.storedSpeakers();
          for (const speaker of stored) voices.push(speakerVoice(lang, speaker));
        }
      } catch (error) {
        console.error("Could not list edge voices", error);
      }
      return voices;
    },
    async speak(text: string, options: SpeakOptions): Promise<void> {
      const config = ports.config.get();
      const speaker = speakerOf(options.lang, options.voiceId);
      engine.cancel();
      const mine = new AbortController();
      controller = mine;
      let blob: Blob;
      try {
        blob = await fetchAudio(ports, config, text, options.lang, speaker, mine.signal);
      } catch (error) {
        if (!(error instanceof ClipMissError) && !mine.signal.aborted) ports.notify("notice.playbackFail");
        throw error;
      }
      if (mine.signal.aborted) throw new Error("cancelled");
      const url = URL.createObjectURL(blob);
      await new Promise<void>((resolve, reject) => {
        const player = new Audio(url);
        player.playbackRate = options.rate;
        audio = player;
        rejectCurrent = reject;
        player.onended = () => resolve();
        player.onerror = () => reject(new Error("edge audio failed"));
        player.play().catch(reject);
      }).finally(() => {
        URL.revokeObjectURL(url);
        if (controller === mine) controller = null;
        audio = null;
        rejectCurrent = null;
      });
    },
    cancel() {
      controller?.abort();
      controller = null;
      audio?.pause();
      rejectCurrent?.(new Error("cancelled"));
    },
  };
  return engine;
}

// Cloud voice engine (ADR 0004/0010, packaged by ADR 0040): English voice
// from the learner's own Cloudflare Worker, and from clips stored on this
// device. Stored clips play even without a Worker or a network; the Worker
// is only asked for new sentences. This package reaches config, the clip
// store and synced clips only through the host ports — it never reads
// browser storage or core internals itself.

import type { FeaturePorts } from "../../lib/features/ports";
import { ClipMissError, langBase, type PrefetchResult, type SpeakOptions, type SpeechEngine, type VoiceInfo } from "../../lib/speech/engine";

const PREFIX = "cloud:";
const CLOUD_SPEAKERS = ["asteria", "angus", "arcas", "orion", "orpheus", "athena", "luna", "zeus", "perseus", "helios", "hera", "stella"];

class CloudVoiceError extends Error {
  constructor(public status: number) {
    super(`cloud voice failed: ${status}`);
  }
}

type CloudConfig = ReturnType<FeaturePorts["config"]["get"]>;

const usable = (ports: FeaturePorts, config: CloudConfig) =>
  config.enabled && Boolean(ports.config.workerOrigin()) && config.key.length > 0 && ports.config.voiceOffered();

async function requestAudio(ports: FeaturePorts, config: CloudConfig, text: string, speaker: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(`${ports.config.workerOrigin()}/tts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, speaker }),
    signal,
  });
  if (!response.ok) throw new CloudVoiceError(response.status);
  return response.blob();
}

const isOnline = () => typeof navigator === "undefined" || navigator.onLine;
const speakerOf = (voiceId?: string) => (voiceId?.startsWith(PREFIX) ? voiceId.slice(PREFIX.length) : CLOUD_SPEAKERS[0]);

async function fetchAudio(ports: FeaturePorts, config: CloudConfig, text: string, speaker: string, signal: AbortSignal): Promise<Blob> {
  const { clipStore } = ports;
  const key = clipStore.clipKey(speaker, text, "en");
  if (config.storeClips && clipStore.hasStorage()) {
    try {
      const hit = await clipStore.find(text, [speaker, ...CLOUD_SPEAKERS.filter((name) => name !== speaker)], "en");
      if (hit) return hit;
    } catch (error) {
      console.error("Could not read the voice cache", error);
    }
  }
  if (clipStore.hasStorage()) {
    try {
      const synced = await ports.syncedClip.fetchClip(key);
      if (synced) return synced;
    } catch (error) {
      console.error("Could not download the synced voice clip", error);
    }
  }
  if (!usable(ports, config) || !isOnline()) throw new ClipMissError();
  const blob = await requestAudio(ports, config, text, speaker, signal);
  if (config.storeClips && clipStore.hasStorage()) {
    clipStore.put(key, blob).catch((error: unknown) => console.error("Could not store the voice clip", error));
  }
  return blob;
}

/**
 * Fetches and stores the audio for sentences that are not stored yet. Stops at the first quota error (429)
 * so the learner can continue tomorrow. The same sentence is only fetched once.
 */
export async function prefetchSentences(
  ports: FeaturePorts,
  sentences: string[],
  _lang: string,
  speakerId: string | undefined,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<PrefetchResult> {
  const config = ports.config.get();
  if (!usable(ports, config) || !config.storeClips || !ports.clipStore.hasStorage()) throw new Error("cloud voice storage is off");
  const speaker = speakerOf(speakerId);
  const unique = [...new Map(sentences.map((text) => [ports.clipStore.clipKey(speaker, text.trim(), "en"), text.trim()])).entries()].filter(([, text]) => text);
  const result: PrefetchResult = { total: unique.length, fetched: 0, alreadyStored: 0, stoppedBy: null };
  onProgress(0, unique.length);
  for (const [index, [key, text]] of unique.entries()) {
    if (signal?.aborted) return { ...result, stoppedBy: "cancelled" };
    if (!isOnline()) return { ...result, stoppedBy: "offline" };
    try {
      if (await ports.clipStore.has(key)) {
        result.alreadyStored += 1;
      } else {
        await ports.clipStore.put(key, await requestAudio(ports, config, text, speaker, signal));
        result.fetched += 1;
      }
    } catch (error) {
      if (signal?.aborted) return { ...result, stoppedBy: "cancelled" };
      console.error("Voice prefetch stopped", error);
      return { ...result, stoppedBy: error instanceof CloudVoiceError && error.status === 429 ? "quota" : "error" };
    }
    onProgress(index + 1, unique.length);
  }
  return result;
}

const speakerVoice = (name: string): VoiceInfo => ({ id: `${PREFIX}${name}`, name: `${name[0].toUpperCase()}${name.slice(1)} (đám mây)`, lang: "en-US" });

export function createCloudEngine(ports: FeaturePorts): SpeechEngine {
  let controller: AbortController | null = null;
  let audio: HTMLAudioElement | null = null;
  let rejectCurrent: ((error: Error) => void) | null = null;

  const engine: SpeechEngine = {
    id: "cloud",
    label: "Giọng đám mây",
    supports: (lang) => {
      if (typeof window === "undefined" || langBase(lang) !== "en") return false;
      const config = ports.config.get();
      return usable(ports, config) || (config.storeClips && ports.clipStore.hasStorage());
    },
    async listVoices(lang: string): Promise<VoiceInfo[]> {
      if (!engine.supports(lang)) return [];
      const config = ports.config.get();
      if (usable(ports, config)) return CLOUD_SPEAKERS.map(speakerVoice);
      try {
        if (!(await ports.clipStore.hasAny())) return [];
        const stored = await ports.clipStore.storedSpeakers();
        return CLOUD_SPEAKERS.filter((name) => stored.includes(name)).map(speakerVoice);
      } catch (error) {
        console.error("Could not list stored voices", error);
        return [];
      }
    },
    async speak(text: string, options: SpeakOptions): Promise<void> {
      const config = ports.config.get();
      const speaker = speakerOf(options.voiceId);
      engine.cancel();
      const mine = new AbortController();
      controller = mine;
      let blob: Blob;
      try {
        blob = await fetchAudio(ports, config, text, speaker, mine.signal);
      } catch (error) {
        if (!(error instanceof ClipMissError) && !mine.signal.aborted) ports.notify("notice.cloudVoiceFail");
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
        player.onerror = () => reject(new Error("cloud audio failed"));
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

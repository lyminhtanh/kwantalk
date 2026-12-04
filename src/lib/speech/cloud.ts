import { clipKey, getClip, hasClip, hasVoiceStorage, putClip } from "../voice-cache";
import { langBase, SpeakOptions, SpeechEngine, VoiceInfo } from "./engine";

const PREFIX = "cloud:";
const CONFIG_KEY = "kwankii.cloudvoice.v1";
export const CLOUD_SPEAKERS = ["asteria", "angus", "arcas", "orion", "orpheus", "athena", "luna", "zeus", "perseus", "helios", "hera", "stella"];

/** `storeClips` keeps every sentence the cloud voice speaks on this device, so replaying it costs no quota. */
export type CloudConfig = { enabled: boolean; url: string; key: string; storeClips: boolean };
const EMPTY: CloudConfig = { enabled: false, url: "", key: "", storeClips: true };

export function readCloudConfig(): CloudConfig {
  try {
    const parsed = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "null") as Partial<CloudConfig> | null;
    return {
      enabled: parsed?.enabled === true,
      url: typeof parsed?.url === "string" ? parsed.url : "",
      key: typeof parsed?.key === "string" ? parsed.key : "",
      storeClips: parsed?.storeClips !== false,
    };
  } catch (error) {
    console.error("Could not read cloud voice settings", error);
    return EMPTY;
  }
}

export function writeCloudConfig(config: CloudConfig) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch (error) {
    console.error("Could not save cloud voice settings", error);
  }
}

/** Returns the Worker origin, or "" when it is not an https (or localhost) URL. */
export function normalizeWorkerUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return "";
    return url.origin;
  } catch {
    return "";
  }
}

const usable = (config: CloudConfig) => config.enabled && Boolean(normalizeWorkerUrl(config.url)) && config.key.length > 0;

let controller: AbortController | null = null;
let audio: HTMLAudioElement | null = null;
let rejectCurrent: ((error: Error) => void) | null = null;

export class CloudVoiceError extends Error {
  constructor(public status: number) {
    super(`cloud voice failed: ${status}`);
  }
}

/** Reads a stored clip when allowed. A broken store never blocks speech: it only means a new request. */
async function storedClip(config: CloudConfig, key: string): Promise<Blob | undefined> {
  if (!config.storeClips || !hasVoiceStorage()) return undefined;
  try {
    return await getClip(key);
  } catch (error) {
    console.error("Could not read the voice cache", error);
    return undefined;
  }
}

async function requestAudio(config: CloudConfig, text: string, speaker: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(`${normalizeWorkerUrl(config.url)}/tts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, speaker }),
    signal,
  });
  if (!response.ok) throw new CloudVoiceError(response.status);
  return response.blob();
}

async function fetchAudio(config: CloudConfig, text: string, speaker: string, signal: AbortSignal): Promise<Blob> {
  const key = clipKey(speaker, text);
  const hit = await storedClip(config, key);
  if (hit) return hit;
  const blob = await requestAudio(config, text, speaker, signal);
  if (config.storeClips && hasVoiceStorage()) {
    putClip(key, blob).catch((error: unknown) => console.error("Could not store the voice clip", error));
  }
  return blob;
}

export type PrefetchResult = { total: number; fetched: number; alreadyStored: number; stoppedBy: "quota" | "error" | "cancelled" | null };

/**
 * Fetches and stores the audio for sentences that are not stored yet. Stops at the first quota error (429)
 * so the learner can continue tomorrow. The same sentence is only fetched once.
 */
export async function prefetchSentences(
  sentences: string[],
  speakerId: string | undefined,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<PrefetchResult> {
  const config = readCloudConfig();
  if (!usable(config) || !config.storeClips || !hasVoiceStorage()) throw new Error("cloud voice storage is off");
  const speaker = speakerId?.startsWith(PREFIX) ? speakerId.slice(PREFIX.length) : CLOUD_SPEAKERS[0];
  const unique = [...new Map(sentences.map((text) => [clipKey(speaker, text), text.trim()])).entries()].filter(([, text]) => text);
  const result: PrefetchResult = { total: unique.length, fetched: 0, alreadyStored: 0, stoppedBy: null };
  onProgress(0, unique.length);
  for (const [index, [key, text]] of unique.entries()) {
    if (signal?.aborted) return { ...result, stoppedBy: "cancelled" };
    try {
      if (await hasClip(key)) {
        result.alreadyStored += 1;
      } else {
        await putClip(key, await requestAudio(config, text, speaker, signal));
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

/** English-only voice from the learner's own Cloudflare Worker. Off until configured and enabled. */
export const cloudEngine: SpeechEngine = {
  id: "cloud",
  label: "Giọng đám mây",
  supports: (lang) => typeof window !== "undefined" && langBase(lang) === "en" && usable(readCloudConfig()),
  async listVoices(lang: string): Promise<VoiceInfo[]> {
    if (!this.supports(lang)) return [];
    return CLOUD_SPEAKERS.map((name) => ({ id: `${PREFIX}${name}`, name: `${name[0].toUpperCase()}${name.slice(1)} (đám mây)`, lang: "en-US" }));
  },
  async speak(text: string, options: SpeakOptions): Promise<void> {
    const config = readCloudConfig();
    if (!usable(config)) throw new Error("cloud voice is not configured");
    const speaker = options.voiceId?.startsWith(PREFIX) ? options.voiceId.slice(PREFIX.length) : CLOUD_SPEAKERS[0];
    this.cancel();
    const mine = new AbortController();
    controller = mine;
    const blob = await fetchAudio(config, text, speaker, mine.signal);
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

/** Checks the Worker with GET /health. Returns an error message, or "" when it works. */
export async function testCloudConnection(config: CloudConfig): Promise<string> {
  const base = normalizeWorkerUrl(config.url);
  if (!base) return "Địa chỉ Worker phải bắt đầu bằng https://.";
  if (!config.key) return "Nhập app key.";
  try {
    const response = await fetch(`${base}/health`, { headers: { Authorization: `Bearer ${config.key}` } });
    if (response.status === 401) return "App key không đúng.";
    if (response.status === 403) return "Worker từ chối domain này. Thêm domain vào ALLOWED_ORIGINS.";
    if (!response.ok) return `Worker trả lỗi ${response.status}.`;
    return "";
  } catch (error) {
    console.error("Cloud voice health check failed", error);
    return "Không kết nối được Worker. Kiểm tra địa chỉ và mạng.";
  }
}

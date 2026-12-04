import { langBase, SpeakOptions, SpeechEngine, VoiceInfo } from "./engine";

const PREFIX = "cloud:";
const CONFIG_KEY = "kwankii.cloudvoice.v1";
const CACHE_NAME = "kwankii-cloud-voice-v1";
export const CLOUD_SPEAKERS = ["asteria", "angus", "arcas", "orion", "orpheus", "athena", "luna", "zeus", "perseus", "helios", "hera", "stella"];

export type CloudConfig = { enabled: boolean; url: string; key: string };
const EMPTY: CloudConfig = { enabled: false, url: "", key: "" };

export function readCloudConfig(): CloudConfig {
  try {
    const parsed = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "null") as Partial<CloudConfig> | null;
    return { enabled: parsed?.enabled === true, url: typeof parsed?.url === "string" ? parsed.url : "", key: typeof parsed?.key === "string" ? parsed.key : "" };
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

async function fetchAudio(config: CloudConfig, text: string, speaker: string, signal: AbortSignal): Promise<Blob> {
  const cacheKey = new Request(`https://cloud-voice.invalid/${encodeURIComponent(`${speaker}\n${text}`)}`);
  const cache = typeof caches === "undefined" ? null : await caches.open(CACHE_NAME);
  const hit = await cache?.match(cacheKey);
  if (hit) return hit.blob();
  const response = await fetch(`${normalizeWorkerUrl(config.url)}/tts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, speaker }),
    signal,
  });
  if (!response.ok) throw new Error(`cloud voice failed: ${response.status}`);
  await cache?.put(cacheKey, response.clone());
  return response.blob();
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

// Core-owned cloud connection settings (ADR 0039): the config under
// `kwankii.cloudvoice.v1`, its change event, Worker URL normalization and the
// health cache. The cloud voice engine itself lives in the lazy
// cloud-voice package and reaches this state only through the
// `config` port; other core features (sync, refine, guide) read it here.

const CONFIG_KEY = "kwankii.cloudvoice.v1";
export const CLOUD_CONFIG_EVENT = "kwankii:cloud-config";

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
    window.dispatchEvent(new Event(CLOUD_CONFIG_EVENT));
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

const HEALTH_KEY = "kwankii.cloudhealth.v1";
export type CloudHealth = { features: string[] };

function healthFor(url: string): CloudHealth | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(HEALTH_KEY) ?? "null") as { url?: unknown; features?: unknown } | null;
    if (!parsed || typeof parsed.url !== "string" || !Array.isArray(parsed.features)) return null;
    if (parsed.url !== normalizeWorkerUrl(url)) return null;
    return { features: parsed.features.filter((item): item is string => typeof item === "string") };
  } catch (error) {
    console.error("Could not read the Worker health record", error);
    return null;
  }
}

/** The features the saved Worker last reported, or null when never checked for this address. */
export function readCloudHealth(): CloudHealth | null {
  return healthFor(readCloudConfig().url);
}

export function writeCloudHealth(url: string, features: string[]) {
  try {
    localStorage.setItem(HEALTH_KEY, JSON.stringify({ url: normalizeWorkerUrl(url), features, at: Date.now() }));
  } catch (error) {
    console.error("Could not save the Worker health record", error);
  }
}

/** Voice needs the Worker's AI part ("tts"). Unknown health keeps the old config-only behavior. */
export function voiceOffered(config: CloudConfig): boolean {
  const health = healthFor(config.url);
  return health === null || health.features.includes("tts");
}

/** Checks the Worker with GET /health. Returns the features it reports, or an error message. */
export async function fetchCloudHealth(config: CloudConfig): Promise<CloudHealth | string> {
  const base = normalizeWorkerUrl(config.url);
  if (!base) return "Địa chỉ Worker phải bắt đầu bằng https://.";
  if (!config.key) return "Nhập app key.";
  try {
    const response = await fetch(`${base}/health`, { headers: { Authorization: `Bearer ${config.key}` } });
    if (response.status === 401) return "App key không đúng.";
    if (response.status === 403) return "Worker từ chối domain này. Thêm domain vào ALLOWED_ORIGINS.";
    if (!response.ok) return `Worker trả lỗi ${response.status}.`;
    const body = (await response.json()) as { features?: unknown };
    if (!Array.isArray(body.features)) return "Worker không báo tính năng. Hãy cập nhật Worker rồi thử lại.";
    return { features: body.features.filter((item): item is string => typeof item === "string") };
  } catch (error) {
    console.error("Cloud voice health check failed", error);
    return "Không kết nối được Worker. Kiểm tra địa chỉ và mạng.";
  }
}

import { normalizeWorkerUrl, readCloudConfig, writeCloudConfig } from "../../speech/cloud";
import type { SetupServices, WorkerHealth } from "./types";

/** A new Worker can take a minute or two to answer, so the check tries again for about two minutes. */
const RETRY = { attempts: 24, delayMs: 5000, timeoutMs: 8000 };

declare global {
  interface Window {
    /** Lets a test shorten the waiting. Not used by the app. */
    __GUIDE_HEALTH_RETRY__?: Partial<typeof RETRY>;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 32 random bytes as URL-safe text. The browser makes it, so it never travels anywhere. */
export function makeAppKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function readHealth(base: string, key: string, timeoutMs: number): Promise<WorkerHealth | "retry"> {
  let response: Response;
  try {
    response = await fetch(`${base}/health`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return "retry";
  }
  if (response.status === 401) return { features: [], problem: "key" };
  if (response.status === 403) return { features: [], problem: "origin" };
  if (!response.ok) return "retry";
  try {
    const body = (await response.json()) as { features?: unknown; version?: unknown };
    const features = Array.isArray(body.features) ? body.features.filter((item): item is string => typeof item === "string") : [];
    return { features, version: typeof body.version === "number" ? body.version : undefined };
  } catch {
    return "retry";
  }
}

/** The real services for the setup flow: the cloud voice settings on this device, and the learner's Worker. */
export function browserSetupServices(): SetupServices {
  return {
    async ensureKey() {
      const config = readCloudConfig();
      if (!config.key) writeCloudConfig({ ...config, key: makeAppKey() });
    },
    async health(url) {
      const base = normalizeWorkerUrl(url);
      const key = readCloudConfig().key;
      if (!base || !key) return null;
      const { attempts, delayMs, timeoutMs } = { ...RETRY, ...window.__GUIDE_HEALTH_RETRY__ };
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (!navigator.onLine) return null;
        const result = await readHealth(base, key, timeoutMs);
        if (result !== "retry") return result;
        if (attempt < attempts - 1) await sleep(delayMs);
      }
      return null;
    },
    async saveWorker(url, features) {
      const config = readCloudConfig();
      // Cloud voice turns on only when the learner asked for it; publishing alone does not need it.
      writeCloudConfig({ ...config, url: normalizeWorkerUrl(url), enabled: features.includes("voice") ? true : config.enabled });
    },
  };
}

export const readAppKey = () => readCloudConfig().key;

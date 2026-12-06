/** The optional features a learner can set up on their own Cloudflare Worker. */
export type Feature = "voice" | "ai" | "publish";

export const STEPS = ["idle", "method", "features", "key", "cloudflare", "secret", "bindings", "url", "device", "download", "run", "paste", "checking", "done", "failed"] as const;
export type Step = (typeof STEPS)[number];

/** Which way round the learner sets up: by hand on the Cloudflare dashboard, or with the terminal script (ADR 0022). */
export type SetupPath = "manual" | "script";

/** The machine the script will run on; it picks the copy-ready commands the card shows. */
export type ScriptDevice = "mac" | "linux" | "windows";

/** Saved on the device. It never holds the app key: the key lives only in the cloud voice settings. */
export type SetupState = {
  v: 1;
  step: Step;
  path: SetupPath | null;
  device: ScriptDevice | null;
  features: Feature[];
  url: string;
  error: string;
  /** Steps already passed, so "back" returns to the step before. */
  history: Step[];
};

export type SetupEvent =
  | { type: "START" }
  | { type: "START_SCRIPT" }
  | { type: "PICK_PATH"; path: SetupPath }
  | { type: "PICK_DEVICE"; device: ScriptDevice }
  | { type: "PICK"; features: Feature[] }
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "SET_URL"; url: string; key?: string }
  | { type: "CANCEL" };

/** What the Worker's /health says. `features` are the names it reports, such as "tts" and "ai-review". */
export type WorkerHealth = { features: string[]; version?: number; /** Set when the Worker answered but refused the app. */ problem?: "key" | "origin" };

/** Everything that touches the outside world. The flow calls these only at the points the learner confirmed; tests replace them. */
export type SetupServices = {
  /** Makes the app key if there is none and keeps it in the cloud voice settings. */
  ensureKey: () => Promise<void>;
  /** Asks the Worker how it is set up. Null means it did not answer. The manual path leaves `key` out and uses the key already saved on this device; the script path passes the key the learner pasted back. */
  health: (url: string, key?: string) => Promise<WorkerHealth | null>;
  /** Keeps the confirmed Worker address in the cloud voice settings. The script path passes its pasted key so it is saved along with the address. */
  saveWorker: (url: string, features: Feature[], key?: string) => Promise<void>;
};

export const INITIAL_SETUP: SetupState = { v: 1, step: "idle", path: null, device: null, features: [], url: "", error: "", history: [] };

/** The Worker feature name each learner feature needs. */
export const REQUIRED_WORKER_FEATURE: Record<Feature, string> = { voice: "tts", ai: "ai-review", publish: "public" };

/** The Cloudflare resource each feature needs bound to the Worker. */
export const REQUIRED_BINDING: Record<Feature, "AI" | "KV"> = { voice: "AI", ai: "AI", publish: "KV" };

/** The Cloudflare resources the chosen features need, with each one named once. */
export const neededBindings = (features: readonly Feature[]) => [...new Set(features.map((feature) => REQUIRED_BINDING[feature]))];

export const isWorkerAddress = (url: string) => /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.workers\.dev\/?$/i.test(url.trim());

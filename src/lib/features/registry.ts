// Static in-repo feature registry (PO-C2, ADR 0040): id → manifest with a
// dynamic `import()` loader. The host imports only this file and the port
// interfaces; package implementations load only when their `enabledWhen`
// holds. Cloud voice reuses its existing on/off signal (the `enabled` flag
// in `kwankii.cloudvoice.v1`, announced by the `kwankii:cloud-config`
// event) instead of a separate features key, so no new storage key exists.

import type { FeatureModule } from "./ports";
import { readCloudConfig } from "../speech/cloud.ts";
import { hasAnyClip, hasVoiceStorage } from "../voice-cache.ts";
import { readPomodoroEnabled } from "./pomodoro-config.ts";

export interface FeatureManifest {
  id: string;
  version: string;
  apiVersion: string;
  name: { vi: string; en: string };
  loader: () => Promise<FeatureModule>;
  ports: string[];
  /** Descriptive: the storage the package works with. The core still owns
   * the key and format; the package reaches data only through its ports. */
  storageNamespace: string;
  /** Whether the host should load the package now. Re-evaluated by the host
   * on the `kwankii:cloud-config` event (PO-C4). May stay asynchronous when
   * the answer depends on stored data (cloud-voice clip fallback). */
  enabledWhen: () => boolean | Promise<boolean>;
}

export const HOST_API_VERSION = "1";

export const FEATURES: FeatureManifest[] = [
  {
    id: "cloud-voice",
    version: "1.0.0",
    apiVersion: "1",
    name: { vi: "Giọng đám mây", en: "Cloud voice" },
    loader: () =>
      import(
        /* webpackChunkName: "feature-cloud-voice" */
        "../../features/cloud-voice"
      ).then((m) => m.default),
    ports: [
      "speech.registerEngine",
      "speech.unregisterEngine",
      "config.get",
      "config.voiceOffered",
      "config.workerOrigin",
      "clipStore.clipKey",
      "clipStore.find",
      "clipStore.put",
      "clipStore.has",
      "clipStore.hasStorage",
      "clipStore.hasAny",
      "clipStore.storedSpeakers",
      "syncedClip.fetchClip",
      "notify",
    ],
    storageNamespace: "kwankii.cloudvoice.v1",
    // PO-C4 signal plus the ADR 0010 stored-clip case: a device with clips
    // but no Worker (a phone that imported a zip backup) still loads the
    // package so stored voices play. With the switch off and nothing
    // stored, the package stays unloaded and its chunk is never requested.
    enabledWhen: async () => {
      const config = readCloudConfig();
      if (config.enabled) return true;
      return config.storeClips && hasVoiceStorage() && (await hasAnyClip());
    },
  },
  {
    // Edge-voice package: neural voices for every language through the same
    // Worker (/tts?engine=edge). Reuses the cloud-voice on/off signal so no
    // new storage key is needed. Off by default; loads only when the Worker
    // is configured or cached clips exist.
    id: "edge-voice",
    version: "1.0.0",
    apiVersion: "1",
    name: { vi: "Giọng đọc mọi ngôn ngữ", en: "Edge voice (every language)" },
    loader: () =>
      import(
        /* webpackChunkName: "feature-edge-voice" */
        "../../features/edge-voice"
      ).then((m) => m.default),
    ports: [
      "speech.registerEngine",
      "speech.unregisterEngine",
      "config.get",
      "config.workerOrigin",
      "clipStore.clipKey",
      "clipStore.find",
      "clipStore.put",
      "clipStore.has",
      "clipStore.hasStorage",
      "clipStore.hasAny",
      "clipStore.storedSpeakers",
      "notify",
    ],
    storageNamespace: "kwankii.cloudvoice.v1",
    enabledWhen: async () => {
      const config = readCloudConfig();
      if (config.enabled) return true;
      return config.storeClips && hasVoiceStorage() && (await hasAnyClip());
    },
  },
  {
    // Second package (ADR 0042, PO-O1): opt-in, off by default, chunk loads
    // only when the always-visible Settings toggle is on (PO-O5 exception
    // to ADR 0037). Turning it off loads nothing and deletes nothing.
    id: "pomodoro",
    version: "1.0.0",
    apiVersion: HOST_API_VERSION,
    name: { vi: "Pomodoro", en: "Pomodoro" },
    loader: () =>
      import(
        /* webpackChunkName: "feature-pomodoro" */
        "../../features/pomodoro"
      ).then((m) => m as unknown as FeatureModule),
    ports: ["lesson.selection", "lesson.writeDone", "clock.now", "clock.every", "storage.get", "storage.set", "notify"],
    storageNamespace: "kwantalk.pomodoro.v1",
    enabledWhen: () => readPomodoroEnabled(),
  },
];

export function getFeatureManifest(id: string): FeatureManifest | null {
  return FEATURES.find((f) => f.id === id) ?? null;
}

// Cloud voice feature package (PO-C1..PO-C6, ADR 0040): registers the cloud
// speech engine with the host and disposes by unregistering it. Config and
// clip data stay where they are; disabling this package deletes nothing.

import type { FeatureHandle, FeatureModule, FeaturePorts } from "../../lib/features/ports";
import { createCloudEngine, prefetchSentences } from "./engine";

export function createCloudVoiceFeature(ports: FeaturePorts): FeatureHandle {
  const engine = createCloudEngine(ports);
  ports.speech.registerEngine(engine);
  return {
    dispose() {
      engine.cancel();
      ports.speech.unregisterEngine(engine.id);
    },
    prefetchSentences: (sentences, lang, speakerId, onProgress, signal) =>
      prefetchSentences(ports, sentences, lang, speakerId, onProgress, signal),
  };
}

const module_: FeatureModule = { create: createCloudVoiceFeature };

export default module_;

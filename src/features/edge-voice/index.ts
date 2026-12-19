// Edge-voice feature package: neural voices for every language through the
// learner's own Worker. Registers the edge-voice engine ahead of the browser
// engine; disabling it loads nothing and deletes nothing.
import type { FeatureHandle, FeatureModule, FeaturePorts } from "../../lib/features/ports";
import { createEdgeVoiceEngine, prefetchSentences } from "./engine";

export function createEdgeVoiceFeature(ports: FeaturePorts): FeatureHandle {
  const engine = createEdgeVoiceEngine(ports);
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

const module_: FeatureModule = { create: createEdgeVoiceFeature };

export default module_;

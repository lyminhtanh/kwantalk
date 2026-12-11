import type { ReviewLangs } from "./ai-review";
import { CloudConfig, normalizeWorkerUrl, readCloudHealth } from "./speech/cloud";
import { readRefinedItems, RefineOutcome } from "./refine-core";

export {
  chunkTexts,
  clipsForPairs,
  clipsForRefined,
  pipeLeftTexts,
  readRefinedItems,
  readStripFillers,
  REFINE_CHUNK_CHARS,
  smartSplitText,
  stripFillersAndStutters,
  writeStripFillers,
  type RefinedItem,
  type RefineOutcome,
  type RefineStatus,
} from "./refine-core";

// Transcript refinement through the learner's own Worker (ADR 0023, ADR 0024). The learner never picks
// a mode up front: the smart-split action cleans locally by rule and, when the Worker offers ai-refine,
// also asks it to translate and fix recognition mistakes in context.

const TIMEOUT_MS = 60_000;

/**
 * The refine controls need only the Worker's address, app key and its refine feature. Unknown health
 * (never checked for this address) keeps them usable; a Worker without the feature answers 404 on the
 * route and the app explains the update then, like AI review (ADR 0013).
 */
export function refineAvailable(config: CloudConfig): boolean {
  if (!normalizeWorkerUrl(config.url) || !config.key) return false;
  const health = readCloudHealth();
  return health === null || health.features.includes("ai-refine");
}

/** Asks the Worker to refine one chunk of transcript lines. The caller chunks and owns the fallback. */
export async function refineChunk(
  config: CloudConfig,
  texts: readonly string[],
  options: { stripFillers: boolean; langs: ReviewLangs; signal?: AbortSignal },
): Promise<RefineOutcome> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return { status: "offline", items: [] };
  const base = normalizeWorkerUrl(config.url);
  if (!base) return { status: "error", items: [] };
  try {
    const response = await fetch(`${base}/ai/refine`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ transcript: texts.join("\n"), stripFillers: options.stripFillers, langs: options.langs }),
      signal: options.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) return { status: "unauthorized", items: [] };
    if (response.status === 404) return { status: "outdated", items: [] };
    if (response.status === 429) return { status: "quota", items: [] };
    if (!response.ok) return { status: "error", items: [] };
    const items = readRefinedItems(await response.json());
    return { status: items.length ? "ok" : "error", items };
  } catch (error) {
    console.error("Transcript refine failed", error);
    return { status: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error", items: [] };
  }
}

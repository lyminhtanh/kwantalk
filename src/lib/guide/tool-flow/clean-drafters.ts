// Clean "standard" draft provider (ADR 0151), lazy-loaded only when the clean
// flow generates drafts so this code stays out of the home initial JS (perf gate).
import { refineAvailable, refineChunk } from "../../refine.ts";
import { readCloudConfig } from "../../speech/cloud.ts";

/** One /ai/refine call per sentence; accepts only a reply with exactly one item. */
export async function cleanDraftForSentence(text: string, langPair: () => { practice: string; meaning: string } | undefined): Promise<string | null> {
  const config = readCloudConfig();
  if (!refineAvailable(config)) return null;
  const pair = langPair() ?? { practice: "en", meaning: "vi" };
  const outcome = await Promise.race([
    refineChunk(config, [text], { stripFillers: true, langs: { practice: pair.practice, meaning: pair.meaning, reason: pair.meaning } }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 20000)),
  ]);
  if (!outcome || outcome.status !== "ok" || outcome.items.length !== 1) return null;
  const en = outcome.items[0].en.trim();
  return en || null;
}

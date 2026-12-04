import { normalizeWorkerUrl, readCloudConfig } from "../speech/cloud";
import { type GuidePassage, passagesForModel, validateGuideAnswer } from "./ai-guide-core";

const TIMEOUT_MS = 20_000;

/** True when the learner's Worker is set up and cloud voice is on, which is when the AI extras show (ADR 0013). */
export function aiGuideAvailable(): boolean {
  const config = readCloudConfig();
  return config.enabled && Boolean(normalizeWorkerUrl(config.url)) && config.key.length > 0;
}

/**
 * Asks the learner's Worker to write a short answer from the passages. Returns null for anything but a good answer:
 * no network, a used-up quota, an old Worker, an empty or ungrounded reply. The guide cards are the answer then, and no error shows.
 */
export async function askGuideModel(question: string, passages: readonly GuidePassage[]): Promise<{ answer: string; used: string[] } | null> {
  if (!aiGuideAvailable() || !navigator.onLine || !passages.length) return null;
  const config = readCloudConfig();
  const sent = passagesForModel(passages);
  try {
    const response = await fetch(`${normalizeWorkerUrl(config.url)}/ai/guide`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.key}` },
      body: JSON.stringify({ question: question.slice(0, 300), passages: sent }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return validateGuideAnswer(await response.json(), sent.map((passage) => passage.id));
  } catch {
    return null;
  }
}

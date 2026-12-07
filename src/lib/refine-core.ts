import type { TimedSentence } from "./sentences.ts";

// Pure core of transcript refinement (ADR 0023): mode storage, chunking and clip mapping.
// Kept apart from the Worker transport in refine.ts so node tests can load it directly.

export type RefineMode = "no-AI" | "cloudflare-gemma";

const MODE_KEY = "kwankii.refineMode.v1";
const FILLERS_KEY = "kwankii.refineFillers.v1";

export function readRefineMode(): RefineMode {
  try {
    return localStorage.getItem(MODE_KEY) === "cloudflare-gemma" ? "cloudflare-gemma" : "no-AI";
  } catch {
    return "no-AI";
  }
}

/** Persists the learner's mode choice. The choice itself never changes anything until a refine runs. */
export function writeRefineMode(mode: RefineMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Storage can be unavailable; the mode then lasts for this visit only.
  }
}

/** Whether the model should drop filler words (`um`, `uh`, `you know`). On unless turned off. */
export function readStripFillers(): boolean {
  try {
    return localStorage.getItem(FILLERS_KEY) !== "0";
  } catch {
    return true;
  }
}

export function writeStripFillers(strip: boolean) {
  try {
    localStorage.setItem(FILLERS_KEY, strip ? "1" : "0");
  } catch {
    // As above: a visit-only setting when storage is unavailable.
  }
}

export type RefinedItem = { en: string; vi: string };
export type RefineStatus = "ok" | "offline" | "unauthorized" | "outdated" | "quota" | "error";
export type RefineOutcome = { status: RefineStatus; items: RefinedItem[] };

/** Chars per Worker call. The Worker accepts 4,000; the margin leaves room for JSON escaping. */
export const REFINE_CHUNK_CHARS = 3500;
const FIELD_MAX = 500;

/**
 * Groups line texts into calls the Worker accepts, keeping each line whole and in order.
 * `from`/`to` are the half-open index range of the original texts in the chunk.
 */
export function chunkTexts(texts: readonly string[], maxChars = REFINE_CHUNK_CHARS): { from: number; to: number; texts: string[] }[] {
  const chunks: { from: number; to: number; texts: string[] }[] = [];
  let current: string[] = [];
  let chars = 0;
  const flush = (to: number) => {
    if (current.length) chunks.push({ from: to - current.length, to, texts: current });
    current = [];
    chars = 0;
  };
  texts.forEach((text, index) => {
    if (current.length && chars + 1 + text.length > maxChars) flush(index);
    chars += (current.length ? 1 : 0) + text.length;
    current.push(text);
  });
  flush(texts.length);
  return chunks;
}

/** Reads the Worker's answer, keeping only items with a practice text; every field is re-checked here. */
export function readRefinedItems(body: unknown): RefinedItem[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const field = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, FIELD_MAX) : "");
  const out: RefinedItem[] = [];
  for (const item of items) {
    const en = field((item as RefinedItem)?.en);
    if (en) out.push({ en, vi: field((item as RefinedItem)?.vi) });
  }
  return out;
}

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * Gives each refined line the approximate recording span its words came from. Refined lines are matched
 * to the source by word position, so re-splitting or dropping fillers keeps a usable clip per line.
 */
export function clipsForRefined(
  source: readonly TimedSentence[],
  refinedTexts: readonly string[],
): ({ startMs: number; endMs: number } | undefined)[] {
  const spans = source.map((sentence) => ({ startMs: sentence.startMs, endMs: Math.max(sentence.endMs, sentence.startMs + 1), words: wordCount(sentence.text) }));
  const sourceWords = spans.reduce((sum, span) => sum + span.words, 0);
  const refinedCounts = refinedTexts.map((text) => Math.max(wordCount(text), 1));
  const refinedWords = refinedCounts.reduce((sum, count) => sum + count, 0);
  if (!sourceWords || !refinedWords) return refinedTexts.map(() => undefined);

  const timeAt = (position: number) => {
    let remaining = Math.min(Math.max(position, 0), sourceWords);
    for (const span of spans) {
      if (remaining <= span.words) return span.startMs + (span.words ? (remaining / span.words) * (span.endMs - span.startMs) : 0);
      remaining -= span.words;
    }
    return spans[spans.length - 1].endMs;
  };

  let cursor = 0;
  return refinedCounts.map((count) => {
    const startMs = Math.round(timeAt((cursor / refinedWords) * sourceWords));
    cursor += count;
    const endMs = Math.round(timeAt((cursor / refinedWords) * sourceWords));
    return { startMs, endMs: Math.max(endMs, startMs + 1) };
  });
}

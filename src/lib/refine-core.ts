import { stripSubtitleCues } from "./clean.ts";
import { splitLongSentence, type TimedSentence } from "./sentences.ts";

// Pure core of transcript refinement (ADR 0023, ADR 0024): chunking, clip mapping and the local
// smart-split transform. Kept apart from the Worker transport in refine.ts so node tests load it directly.

const FILLERS_KEY = "kwankii.refineFillers.v1";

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

const FILLER_WORDS = /\b(?:um+|uh+|er+|erm+|uhm+)\b[ \t]*[,;:]*[ \t]*/gi;
const YOU_KNOW = /\byou know\b[ \t]*[,;:]*[ \t]*/gi;
const STUTTER = /\b(\w+)(?:[ \t]+\1\b)+/gi;
const capitalizeFirst = (text: string) => text.replace(/^[a-z]/, (letter) => letter.toUpperCase());

/**
 * Drops filler words and immediate stutters (`but but`) from one piece of speech text.
 * Deterministic and word-local: it never joins or splits sentences.
 */
export function stripFillersAndStutters(text: string): string {
  return text
    .replace(FILLER_WORDS, "")
    .replace(YOU_KNOW, "")
    .replace(STUTTER, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .trim();
}

/**
 * The local half of "Tách câu thông minh" (ADR 0024): merges lines that break mid-sentence into
 * paragraphs, optionally strips fillers/stutters, then re-splits into sentences, cutting any piece
 * over 22 words at a clause boundary. Lines already paired with `|` pass through untouched, in place.
 */
export function smartSplitText(input: string, stripFillers: boolean): string {
  input = stripSubtitleCues(input);
  const out: string[] = [];
  let buffer: string[] = [];
  const flush = () => {
    if (!buffer.length) return;
    let text = buffer.join(" ").replace(/\s+/g, " ").trim();
    buffer = [];
    if (stripFillers) text = stripFillersAndStutters(text);
    for (const sentence of text.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean)) {
      for (const piece of splitLongSentence(sentence)) {
        const ended = /[.!?…]["'”’)]*$/.test(piece) ? piece : `${piece}.`;
        out.push(capitalizeFirst(ended));
      }
    }
  };
  for (const rawLine of input.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.includes("|")) {
      flush();
      out.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();
  return out.join("\n");
}

/** The practice texts of lines that already carry a `|` meaning, so callers can leave those pairs alone. */
export function pipeLeftTexts(input: string): Set<string> {
  const out = new Set<string>();
  for (const rawLine of input.split(/\r?\n/)) {
    const line = rawLine.trim();
    const cut = line.indexOf("|");
    if (cut > 0) out.add(line.slice(0, cut).trim());
  }
  return out;
}

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * Gives each refined line the approximate recording span its words came from. Refined lines are matched
 * to the source by word position, so re-splitting or dropping fillers keeps a usable clip per line.
 */
const normalizeWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).join(" ");

/**
 * ADR 0135: maps preview pairs to timed recording sentences BY CONTENT, in order.
 * A pair gets the span of the next 1-3 source sentences whose normalized words
 * join up exactly to the pair, or its word-share sub-span when cleanup split one
 * source sentence into consecutive pairs. Anything unmatched gets no clip
 * (honest TTS fallback) instead of a wrong-index clip.
 */
export function clipsForPairs(
  source: readonly { startMs: number; endMs: number; text: string }[],
  texts: readonly string[],
): ({ startMs: number; endMs: number } | undefined)[] {
  const normalized = source.map((sentence) => normalizeWords(sentence.text));
  let cursor = 0;
  let consumed = 0; // words of source[cursor] already handed to earlier split pairs
  return texts.map((text) => {
    const target = normalizeWords(text);
    if (!target) return undefined;
    for (let take = 1; take <= 3 && cursor + take <= source.length; take += 1) {
      const joined = normalized.slice(cursor, cursor + take).join(" ");
      const joinedWords = joined.split(" ").filter(Boolean);
      const tail = joinedWords.slice(consumed);
      if (tail.join(" ") === target) {
        const firstWords = normalized[cursor].split(" ").filter(Boolean).length;
        const startMs = consumed && firstWords
          ? Math.round(source[cursor].startMs + (consumed / firstWords) * (source[cursor].endMs - source[cursor].startMs))
          : source[cursor].startMs;
        const clip = { startMs, endMs: source[cursor + take - 1].endMs };
        cursor += take;
        consumed = 0;
        return clip;
      }
    }
    const here = normalized[cursor];
    if (here) {
      const words = here.split(" ").filter(Boolean);
      const rest = words.slice(consumed);
      if (rest.slice(0, target.split(" ").length).join(" ") === target && rest.length > target.split(" ").length) {
        const share = target.split(" ").length / words.length;
        const from = consumed / words.length;
        const clip = {
          startMs: Math.round(source[cursor].startMs + from * (source[cursor].endMs - source[cursor].startMs)),
          endMs: Math.round(source[cursor].startMs + (from + share) * (source[cursor].endMs - source[cursor].startMs)),
        };
        consumed += target.split(" ").length;
        return clip;
      }
    }
    return undefined;
  });
}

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

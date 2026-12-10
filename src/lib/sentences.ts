import type { Segment } from "./transcribe/engine";

export type TimedSentence = { text: string; startMs: number; endMs: number; translation?: string };

const SENTENCE_END = /(?<=[.!?])\s+/;
const LEAD_MS = 1000;
const TAIL_MS = 500;

/** Longest piece the no-AI splitter leaves whole. Longer pieces are cut at a clause boundary. */
export const MAX_SENTENCE_WORDS = 22;
const CLAUSE_STARTERS = new Set(["and", "but", "so", "because", "which", "while", "when", "if", "then"]);
const CLAUSE_END = /[,;:]["'”’)]*$/;
const SENTENCE_END_CHAR = /[.!?…]["'”’)]*$/;

const capitalize = (text: string) => text.replace(/^[a-z]/, (letter) => letter.toUpperCase());
const wordStart = (word: string) => word.replace(/^["'“‘(]+/, "").replace(/[^A-Za-z].*$/, "").toLowerCase();

/**
 * Cuts one over-long piece at the clause boundary nearest its middle, then repeats on each side.
 * A piece with no boundary (one long clause) stays whole. Deterministic: no model, words unchanged
 * apart from a capital at each new start and the punctuation the cut itself needs.
 */
export function splitLongSentence(text: string): string[] {
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= MAX_SENTENCE_WORDS) return trimmed ? [trimmed] : [];
  const middle = words.length / 2;
  let best = -1;
  for (let cut = 4; cut <= words.length - 4; cut += 1) {
    const boundary = CLAUSE_END.test(words[cut - 1]) || CLAUSE_STARTERS.has(wordStart(words[cut]));
    if (boundary && (best < 0 || Math.abs(cut - middle) < Math.abs(best - middle))) best = cut;
  }
  if (best < 0) return [trimmed];
  const leftWords = words.slice(0, best);
  const rightWords = words.slice(best);
  // A cut before a conjunction needs a comma to close the left piece; a cut after , ; : already has one.
  if (!SENTENCE_END_CHAR.test(leftWords[leftWords.length - 1]) && !CLAUSE_END.test(leftWords[leftWords.length - 1])) {
    leftWords[leftWords.length - 1] += ",";
  }
  const left = leftWords.join(" ");
  const right = rightWords.join(" ");
  const tail = SENTENCE_END_CHAR.test(right) ? "" : ".";
  return [...splitLongSentence(left), ...splitLongSentence(right + tail)].map(capitalize);
}

/**
 * Display-only pieces for the live transcript while recording (ADR 0070): split a finished
 * segment at real sentence ends, and cut an over-long piece (>22 words) at a clause boundary
 * nearest its middle — the same boundary rule as `splitLongSentence`, but WITHOUT its edits:
 * no added comma/period, no capitalisation, so nothing is invented while the learner watches.
 * A piece with no clause boundary stays one piece (still shown, numbered). The stored lesson
 * keeps the existing `toTimedSentences` split at stop time.
 */
export function liveDisplayPieces(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(SENTENCE_END)) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    if (words.length <= MAX_SENTENCE_WORDS) { out.push(trimmed); continue; }
    const middle = words.length / 2;
    let best = -1;
    for (let cut = 4; cut <= words.length - 4; cut += 1) {
      const boundary = CLAUSE_END.test(words[cut - 1]) || CLAUSE_STARTERS.has(wordStart(words[cut]));
      if (boundary && (best < 0 || Math.abs(cut - middle) < Math.abs(best - middle))) best = cut;
    }
    if (best < 0) { out.push(trimmed); continue; }
    out.push(...liveDisplayPieces(words.slice(0, best).join(" ")), ...liveDisplayPieces(words.slice(best).join(" ")));
  }
  return out;
}

/**
 * Turns recognition segments into sentences with approximate clips. A segment's `atMs` is when it finished,
 * so its sentences share the span from the previous segment's end to its own end, split by length.
 */
export function toTimedSentences(segments: Segment[], totalMs: number, translations?: readonly (string | undefined)[]): TimedSentence[] {
  const out: TimedSentence[] = [];
  let previousEnd = 0;
  for (const [segmentIndex, segment] of segments.entries()) {
    const pieces = segment.text.split(SENTENCE_END).flatMap((piece) => splitLongSentence(piece));
    const total = pieces.reduce((sum, piece) => sum + piece.length, 0) || 1;
    const span = Math.max(segment.atMs - previousEnd, 1);
    let cursor = previousEnd;
    for (const piece of pieces) {
      const length = (piece.length / total) * span;
      const translation = pieces.length === 1 ? translations?.[segmentIndex] : undefined;
      out.push({
        text: piece,
        startMs: Math.max(0, Math.round(cursor - LEAD_MS)),
        endMs: Math.min(totalMs, Math.round(cursor + length + TAIL_MS)),
        ...(translation ? { translation } : {}),
      });
      cursor += length;
    }
    previousEnd = segment.atMs;
  }
  return out;
}

/** Chunk a >22-word sentence for playback: clause split first, else even word chunks (~10 words). */
export function chunksForSpeech(text: string): string[] {
  const parts = splitLongSentence(text);
  if (parts.length > 1) return parts;
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= MAX_SENTENCE_WORDS) return parts;
  const out: string[] = [];
  for (let i = 0; i < words.length; i += 10) out.push(words.slice(i, i + 10).join(" "));
  return out.length ? out : parts;
}

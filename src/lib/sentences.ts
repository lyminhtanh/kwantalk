import type { Segment } from "./transcribe/engine";

export type TimedSentence = { text: string; startMs: number; endMs: number; translation?: string };

const SENTENCE_END = /(?<=[.!?;·])\s+/;
const LEAD_MS = 1000;
const TAIL_MS = 500;

/**
 * Longest piece the no-AI splitter leaves whole (ADR 0134): 22 words — the top of the
 * ~20–25-word shadowing practice range, so a recognised run-on becomes learnable pieces
 * instead of one 55-word sentence. Longer pieces are cut, never mid-word (see below).
 */
export const MAX_SENTENCE_WORDS = 22;
const CLAUSE_STARTERS = new Set([
  "and", "but", "so", "because", "which", "while", "when", "if", "then",
  "or", "nor", "yet", "for", "as", "that", "who", "whom", "where", "after",
  "before", "since", "although", "though", "whereas", "until", "unless",
]);
const CLAUSE_END = /[,;:·]["'”’)]*$/;
const SENTENCE_END_CHAR = /[.!?…]["'”’)]*$/;

const capitalize = (text: string) => text.replace(/^[a-z]/, (letter) => letter.toUpperCase());
const wordStart = (word: string) => word.replace(/^["'“‘(]+/, "").replace(/[^A-Za-z].*$/, "").toLowerCase();

/**
 * Cuts one over-long piece (>22 words, ADR 0134) at the clause boundary nearest its middle,
 * then repeats on each side. Boundary preference, in order: a clause end (, ; : ·) or a clause
 * starter (and/but/so/because/which/…) nearest the middle; otherwise the plain word boundary
 * nearest the middle — a recognised run-on often has no punctuation at all, and a word-boundary
 * cut beats one unlearnable 55-word sentence. NEVER cuts mid-word: a single spaceless token
 * (too few words, or one very long word) stays whole. Deterministic: no model, words unchanged
 * apart from a capital at each new start and the punctuation the cut itself needs.
 */
export function splitLongSentence(text: string): string[] {
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= MAX_SENTENCE_WORDS) return trimmed ? [trimmed] : [];
  const middle = words.length / 2;
  const nearest = (cut: number, best: number) => (best < 0 || Math.abs(cut - middle) < Math.abs(best - middle) ? cut : best);
  let best = -1;
  let fallback = -1;
  for (let cut = 4; cut <= words.length - 4; cut += 1) {
    if (CLAUSE_END.test(words[cut - 1]) || CLAUSE_STARTERS.has(wordStart(words[cut]))) best = nearest(cut, best);
    // Any inter-word boundary is a legal last resort (never inside a word).
    fallback = nearest(cut, fallback);
  }
  if (fallback < 0) return [trimmed]; // 5–22 words handled above; too short to cut safely
  const cutAt = best >= 0 ? best : fallback;
  const leftWords = words.slice(0, cutAt);
  const rightWords = words.slice(cutAt);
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
 * With no clause mark at all it falls back to the word boundary nearest the middle (ADR 0134),
 * so the live list matches the stored split — still verbatim, never mid-word.
 */
export function liveDisplayPieces(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(SENTENCE_END)) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    if (words.length <= MAX_SENTENCE_WORDS) { out.push(trimmed); continue; }
    const middle = words.length / 2;
    const nearest = (cut: number, best: number) => (best < 0 || Math.abs(cut - middle) < Math.abs(best - middle) ? cut : best);
    let best = -1;
    let fallback = -1;
    for (let cut = 4; cut <= words.length - 4; cut += 1) {
      if (CLAUSE_END.test(words[cut - 1]) || CLAUSE_STARTERS.has(wordStart(words[cut]))) best = nearest(cut, best);
      fallback = nearest(cut, fallback);
    }
    const cutAt = best >= 0 ? best : fallback;
    if (cutAt < 0) { out.push(trimmed); continue; }
    out.push(...liveDisplayPieces(words.slice(0, cutAt).join(" ")), ...liveDisplayPieces(words.slice(cutAt).join(" ")));
  }
  return out;
}

/**
 * Turns recognition segments into sentences with approximate clips. A segment's `atMs` is when it finished,
 * so its sentences share the span from the previous segment's end to its own end, split linearly by
 * character position (ADR 0134): boundaries are shared between neighbours, so pieces of one segment
 * cover its span exactly with no overlap and no gap — only the outer lead/tail padding remains.
 */
export function toTimedSentences(segments: Segment[], totalMs: number, translations?: readonly (string | undefined)[]): TimedSentence[] {
  const out: TimedSentence[] = [];
  let previousEnd = 0;
  for (const [segmentIndex, segment] of segments.entries()) {
    const pieces = segment.text.split(SENTENCE_END).flatMap((piece) => splitLongSentence(piece));
    const total = pieces.reduce((sum, piece) => sum + piece.length, 0) || 1;
    const span = Math.max(segment.atMs - previousEnd, 1);
    const boundaryAt = (chars: number) => previousEnd + (chars / total) * span;
    let chars = 0;
    for (const [pieceIndex, piece] of pieces.entries()) {
      const start = boundaryAt(chars);
      chars += piece.length;
      const end = boundaryAt(chars);
      const translation = pieces.length === 1 ? translations?.[segmentIndex] : undefined;
      out.push({
        text: piece,
        startMs: Math.max(0, Math.round(pieceIndex === 0 ? start - LEAD_MS : start)),
        endMs: Math.min(totalMs, Math.round(pieceIndex === pieces.length - 1 ? end + TAIL_MS : end)),
        ...(translation ? { translation } : {}),
      });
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

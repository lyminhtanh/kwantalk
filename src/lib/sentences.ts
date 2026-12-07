import type { Segment } from "./transcribe/engine";

export type TimedSentence = { text: string; startMs: number; endMs: number; translation?: string };

const SENTENCE_END = /(?<=[.!?])\s+/;
const LEAD_MS = 1000;
const TAIL_MS = 500;

/**
 * Turns recognition segments into sentences with approximate clips. A segment's `atMs` is when it finished,
 * so its sentences share the span from the previous segment's end to its own end, split by length.
 */
export function toTimedSentences(segments: Segment[], totalMs: number, translations?: readonly (string | undefined)[]): TimedSentence[] {
  const out: TimedSentence[] = [];
  let previousEnd = 0;
  for (const [segmentIndex, segment] of segments.entries()) {
    const pieces = segment.text.split(SENTENCE_END).map((piece) => piece.trim()).filter(Boolean);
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

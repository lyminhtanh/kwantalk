// Rule-based cleanup of pasted lessons (ADR 0013). No model: the result is fixed, free and works offline.
// It handles the shape Discord shows: a heading, then lines that hold an English sentence and its Vietnamese
// translation run together. Lines that already use "English | Tiếng Việt" are left alone.

export type CleanSummary = {
  /** Lines cut into an English and a Vietnamese part. */
  split: number;
  /** Heading-like lines that were removed. */
  dropped: string[];
  /** Lines that hold only Vietnamese, kept as they are so the learner can decide. */
  vietnameseOnly: number;
};

const VI_CHARS = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const SENTENCE_END = /[.!?…]["'”’)]*$/;
const BOUNDARY = /([.!?…]["'”’)]*)\s+(?=\S)/g;
const HEADING_MAX_WORDS = 12;

export const hasVietnamese = (text: string) => VI_CHARS.test(text);

const wordsOf = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/** A short Vietnamese line with no sentence ending, such as "Các câu nổi bật (có trong flashcard)". */
function isHeading(line: string): boolean {
  return hasVietnamese(line) && !/[.!?…]/.test(line) && wordsOf(line).length <= HEADING_MAX_WORDS;
}

/** Cuts a line where the English ends and the Vietnamese starts, or returns null when there is no such place. */
export function splitLine(line: string): { en: string; vi: string } | null {
  BOUNDARY.lastIndex = 0;
  for (let match = BOUNDARY.exec(line); match; match = BOUNDARY.exec(line)) {
    const cut = match.index + match[1].length;
    const left = line.slice(0, cut).trim();
    const right = line.slice(cut).trim();
    // A Vietnamese sentence can start with a word that has no accent ("Trao đổi chất"), so look at its first two words.
    const opening = wordsOf(right).slice(0, 2).join(" ");
    if (left && right && !hasVietnamese(left) && hasVietnamese(opening) && SENTENCE_END.test(left)) return { en: left, vi: right };
  }
  return null;
}

const TIMESTAMP_LINE = /-->/;
const CUE_INDEX = /^\d+$/;

/** Strips SRT/VTT furniture (ADR 0055): WEBVTT header, cue numbers and `-->` timestamp lines, and HTML tags inside cues. Cues broken mid-sentence are joined to the next cue before sentence splitting. Non-subtitle text is returned unchanged. Local only: no fetch, no Worker. */
export function stripSubtitleCues(input: string): string {
  if (!TIMESTAMP_LINE.test(input) && !/^WEBVTT/m.test(input)) return input;
  const blocks = input.split(/\r?\n\s*\r?\n/);
  const cues: string[] = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const textLines = lines.filter(
      (l) => !/^WEBVTT/i.test(l) && !TIMESTAMP_LINE.test(l) && !CUE_INDEX.test(l) && !/^NOTE\s/i.test(l),
    );
    const text = textLines.join(" ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const prev = cues[cues.length - 1];
    if (prev && !SENTENCE_END.test(prev)) cues[cues.length - 1] = `${prev} ${text}`;
    else cues.push(text);
  }
  return cues.join("\n");
}

/** Returns text in the "English | Tiếng Việt" form the importer reads, plus what was changed. */
export function cleanPaste(input: string): { text: string; summary: CleanSummary } {
  input = stripSubtitleCues(input);
  const summary: CleanSummary = { split: 0, dropped: [], vietnameseOnly: 0 };
  const out: string[] = [];
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      out.push(raw);
      continue;
    }
    if (line.includes("|")) {
      out.push(line);
      continue;
    }
    if (isHeading(line)) {
      summary.dropped.push(line);
      continue;
    }
    const pair = splitLine(line);
    if (pair) {
      summary.split += 1;
      out.push(`${pair.en} | ${pair.vi}`);
      continue;
    }
    if (hasVietnamese(line)) summary.vietnameseOnly += 1;
    out.push(line);
  }
  return { text: out.join("\n"), summary };
}

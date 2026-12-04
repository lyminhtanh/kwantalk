export type Level = "correct" | "close" | "wrong" | "silent";
export type WordMark = { word: string; ok: boolean };
export type Attempt = { score: number; level: Level; heard: string; marks: WordMark[] };

export const CORRECT_AT = 0.9;
export const CLOSE_AT = 0.6;

/** Lowercase words without punctuation. Apostrophes inside words are kept so "don't" stays one word. */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^'+|'+$/g, ""))
    .filter(Boolean);
}

/** Marks which target words appear, in order, in what was heard (longest common subsequence). */
export function scoreAttempt(target: string, heard: string): Attempt {
  const want = words(target);
  const got = words(heard);
  if (!got.length) return { score: 0, level: "silent", heard: heard.trim(), marks: want.map((word) => ({ word, ok: false })) };
  const table = Array.from({ length: want.length + 1 }, () => new Array<number>(got.length + 1).fill(0));
  for (let i = 1; i <= want.length; i += 1) {
    for (let j = 1; j <= got.length; j += 1) {
      table[i][j] = want[i - 1] === got[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1]);
    }
  }
  const matched = new Set<number>();
  for (let i = want.length, j = got.length; i > 0 && j > 0;) {
    if (want[i - 1] === got[j - 1]) {
      matched.add(i - 1);
      i -= 1;
      j -= 1;
    } else if (table[i - 1][j] >= table[i][j - 1]) i -= 1;
    else j -= 1;
  }
  const score = want.length ? table[want.length][got.length] / want.length : 0;
  const level: Level = score >= CORRECT_AT ? "correct" : score >= CLOSE_AT ? "close" : "wrong";
  return { score, level, heard: heard.trim(), marks: want.map((word, index) => ({ word, ok: matched.has(index) })) };
}

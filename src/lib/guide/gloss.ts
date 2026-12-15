import type { UiLang } from "../i18n";

// R6 (R5 point 4): assistant answers drop jargon on a first-time reader
// ("Worker", ".json", ".zip", "bản quyền"). Gloss each term inline at its
// FIRST use — appended as a parenthetical just before the end of the
// sentence that first uses it, so the original wording stays contiguous
// (e.g. "Worker/Directory cộng đồng nào được cấu hình" is never split).
const GLOSSES: Record<UiLang, [RegExp, string][]> = {
  vi: [
    [/\bWorker\b/, "Worker: chỗ lưu trên mạng của app"],
    [/\.json\b/i, ".json: tệp chữ chứa bài học của bạn"],
    [/\.zip\b/i, ".zip: tệp nén gói nhiều tệp lại cho nhẹ"],
    [/bản quyền/i, "bản quyền: quyền dùng bài và âm thanh của người khác"],
    [/copyright/i, "copyright: bản quyền — quyền dùng bài của người khác"],
  ],
  en: [
    [/\bWorker\b/, "Worker: the app's online storage"],
    [/\.json\b/i, ".json: a text file holding your lesson"],
    [/\.zip\b/i, ".zip: a compressed file packing several files together"],
    [/bản quyền/i, "bản quyền: someone else's rights over the lesson/audio"],
    [/copyright/i, "copyright: someone else's rights over the lesson"],
  ],
};

export function glossJargon(text: string, lang: UiLang): string {
  let out = text;
  for (const [pattern, gloss] of GLOSSES[lang]) {
    const match = pattern.exec(out);
    if (!match) continue;
    // Sentence (or line) containing the term: from term to its end punctuation.
    const rest = out.slice(match.index);
    const endrel = rest.search(/[.!?\n]/);
    const insertAt = endrel === -1 ? out.length : match.index + endrel;
    out = `${out.slice(0, insertAt)} (${gloss})${out.slice(insertAt)}`;
  }
  return out;
}

import type { UiLang } from "../i18n";

// R6 (R5 point 4): assistant answers drop jargon on a first-time reader
// ("Worker", ".json", ".zip", "bản quyền"). Gloss each term inline at its
// FIRST use in the rendered answer; later uses stay bare.
const GLOSSES: Record<UiLang, [RegExp, string][]> = {
  vi: [
    [/\bWorker\b/, "Worker (chỗ lưu trên mạng của app)"],
    [/\.json\b/i, ".json (tệp chữ chứa bài học của bạn)"],
    [/\.zip\b/i, ".zip (tệp nén gói nhiều tệp lại cho nhẹ)"],
    [/bản quyền/i, "bản quyền (quyền dùng bài và âm thanh của người khác)"],
    [/copyright/i, "copyright (bản quyền — quyền dùng bài của người khác)"],
  ],
  en: [
    [/\bWorker\b/, "Worker (the app's online storage)"],
    [/\.json\b/i, ".json (a text file holding your lesson)"],
    [/\.zip\b/i, ".zip (a compressed file packing several files together)"],
    [/bản quyền/i, "bản quyền (someone else's rights over the lesson/audio)"],
    [/copyright/i, "copyright (someone else's rights over the lesson)"],
  ],
};

export function glossJargon(text: string, lang: UiLang): string {
  let out = text;
  for (const [pattern, replacement] of GLOSSES[lang]) {
    out = out.replace(pattern, replacement); // first occurrence only (no /g/)
  }
  return out;
}

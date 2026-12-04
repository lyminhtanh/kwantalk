// Pure helpers for public lessons (ADR 0014). No browser calls and no runtime imports, so Node tests can load this file.

export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { beginner: "Dễ", intermediate: "Trung bình", advanced: "Khó" };
export const REPORT_REASONS = ["copyright", "harmful", "spam", "broken"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REASON_LABEL: Record<ReportReason, string> = {
  copyright: "Vi phạm bản quyền",
  harmful: "Nội dung nguy hại",
  spam: "Rác hoặc quảng cáo",
  broken: "Bài bị lỗi hoặc vỡ",
};

/** One lesson in the Directory's search results. */
export type DirectoryEntry = {
  key: string;
  title: string;
  level: string;
  topic: string;
  sentence_count: number;
  author: string | null;
  date_published: string;
  lesson_url: string;
  feed_url: string;
};

type PairLike = { english: string; vietnamese: string };
type LessonLike = { id: string; title: string; pairs: PairLike[] };

export const MAX_PUBLIC_SENTENCES = 200;
const MAX_FIELD = 500;

/** Why a lesson cannot be published, or "" when it can. The Worker enforces the same limits. */
export function whyNotPublishable(lesson: LessonLike): string {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(lesson.id)) return "Bài này có mã cũ nên chưa đăng được.";
  if (!lesson.pairs.length) return "Bài chưa có câu nào.";
  if (lesson.pairs.length > MAX_PUBLIC_SENTENCES) return `Bài có hơn ${MAX_PUBLIC_SENTENCES} câu.`;
  if (lesson.pairs.some((pair) => !pair.english.trim() || !pair.vietnamese.trim())) return "Có câu chưa có bản dịch.";
  if (lesson.pairs.some((pair) => pair.english.length > MAX_FIELD || pair.vietnamese.length > MAX_FIELD)) return "Có câu quá dài.";
  return "";
}

export type PublishMeta = { level: string; topic: string; displayName: string };

/** The body for PUT /public/lessons/<id>. `rights` is true only because the learner ticked the box before this is built. */
export function buildPublishBody(lesson: LessonLike, meta: PublishMeta) {
  return {
    title: lesson.title,
    language: "en",
    level: (LEVELS as readonly string[]).includes(meta.level) ? meta.level : "",
    topic: meta.topic.trim(),
    displayName: meta.displayName.trim(),
    rights: true,
    sentences: lesson.pairs.map((pair) => ({ en: pair.english.trim(), vi: pair.vietnamese.trim() })),
  };
}

/** The worker host and lesson id of a search result, from its lesson address. Both are empty if the address is not what the Directory sends. */
export function entryOrigin(entry: Pick<DirectoryEntry, "lesson_url">): { host: string; id: string } {
  try {
    const url = new URL(entry.lesson_url);
    const match = /^\/public\/lessons\/([A-Za-z0-9_-]{6,64})$/.exec(url.pathname);
    if (url.protocol !== "https:" || !match) return { host: "", id: "" };
    return { host: url.hostname, id: match[1] };
  } catch {
    return { host: "", id: "" };
  }
}

/** The `source.feed` value that marks a lesson imported from a public Worker, so it is not imported twice (ADR 0012). */
export const communitySourceId = (host: string) => `community:${host}`;

const FILLER = new Set(["tim", "bai", "ve", "cho", "toi", "minh", "cong", "dong", "hoc", "lesson", "lessons", "find", "search", "about", "me", "a", "the", "for", "community", "nao", "giup"]);
const LEVEL_WORDS: [Level, string[]][] = [
  ["beginner", ["co ban", "beginner", "easy", "moi bat dau"]],
  ["intermediate", ["trung binh", "intermediate", "medium"]],
  ["advanced", ["nang cao", "advanced", "hard"]],
];

// "dễ" and "khó" count only with their accents: without them they are also "đề" and "kho".
const ACCENTED_LEVEL: Record<string, Level> = { "dễ": "beginner", "khó": "advanced" };

const fold = (text: string) => text.toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Turns "tìm bài về nhà hàng, dễ" into the words to search for and a level. Words are kept with their accents, since lesson titles have them. */
export function parseSearchQuery(text: string): { q: string; level: Level | "" } {
  let level: Level | "" = "";
  let rest = ` ${fold(text).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()} `;
  const original = text.replace(/[,;.!?]/g, " ").split(/\s+/).filter(Boolean);
  const used = new Set<string>();
  const accented = new Set<string>();
  for (const word of original) {
    const found = ACCENTED_LEVEL[word.toLowerCase()];
    if (found) {
      level = found;
      accented.add(word);
    }
  }
  for (const [name, words] of LEVEL_WORDS) {
    for (const word of words) {
      if (rest.includes(` ${word} `)) {
        level = name;
        rest = rest.replace(` ${word} `, " ");
        word.split(" ").forEach((part) => used.add(part));
      }
    }
  }
  const kept = original.filter((word) => {
    const key = fold(word);
    return key && !FILLER.has(key) && !used.has(key) && !accented.has(word);
  });
  return { q: kept.join(" ").slice(0, 100), level };
}

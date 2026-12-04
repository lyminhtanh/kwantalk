import pagesJson from "./pages.json";

export type GuideAction = { label: string; href: string };
export type GuidePage = { id: string; title: string; keywords: string[]; actions: GuideAction[]; body: string };

export const GUIDE_PAGES = pagesJson as GuidePage[];

const STOPWORDS = new Set(["toi", "la", "va", "cho", "cua", "co", "khong", "the", "nao", "lam", "sao", "de", "muon", "can", "minh", "ban", "voi", "mot", "nhung", "duoc", "thi", "o", "tren", "the", "a", "an", "to", "how", "do", "i", "my", "the", "is", "in"]);

/** Lowercase, strip Vietnamese diacritics, split into words. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 2 && !STOPWORDS.has(word));
}

/** Words from the title and keywords count three times as much as body words. */
function weightedTokens(page: GuidePage): string[] {
  const strong = tokenize(`${page.title} ${page.keywords.join(" ")}`);
  return [...strong, ...strong, ...strong, ...tokenize(page.body)];
}

const prefixMatch = (word: string, term: string) => word === term || (term.length >= 4 && (word.startsWith(term) || term.startsWith(word)) && Math.min(word.length, term.length) >= 4);

/** BM25-lite keyword retrieval over the bundled pages. Returns at most `limit` pages with a positive score. */
export function searchGuide(query: string, limit = 3, pages: readonly GuidePage[] = GUIDE_PAGES): GuidePage[] {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length) return [];
  const docs = pages.map((page) => ({ page, tokens: weightedTokens(page) }));
  const average = docs.reduce((sum, doc) => sum + doc.tokens.length, 0) / Math.max(docs.length, 1);
  const k1 = 1.4;
  const b = 0.6;
  const scored = docs.map(({ page, tokens }) => {
    let score = 0;
    for (const term of terms) {
      const df = docs.filter((doc) => doc.tokens.some((word) => prefixMatch(word, term))).length;
      if (!df) continue;
      const tf = tokens.filter((word) => prefixMatch(word, term)).length;
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * tokens.length) / average)));
    }
    return { page, score };
  });
  return scored.filter((item) => item.score > 0).sort((a, b2) => b2.score - a.score).slice(0, limit).map((item) => item.page);
}

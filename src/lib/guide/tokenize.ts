const STOPWORDS = new Set(["toi", "la", "va", "cho", "cua", "co", "khong", "the", "nao", "lam", "sao", "de", "muon", "can", "minh", "ban", "voi", "mot", "nhung", "duoc", "thi", "o", "tren", "a", "an", "to", "how", "do", "i", "my", "is", "in", "what", "can", "me", "it", "of", "and", "or", "you", "does", "not"]);

/** Words that mean the same thing for the guide. Each key is expanded to its listed words when a question is searched. */
const SYNONYMS: Record<string, string[]> = {
  dang: ["publish", "chia", "cong", "khai"],
  publish: ["dang", "chia", "cong", "khai", "public"],
  public: ["cong", "khai", "chia", "publish"],
  chia: ["share", "public", "cong", "khai"],
  share: ["chia", "public", "cong", "khai"],
  tim: ["search", "kiem", "find"],
  search: ["tim", "kiem"],
  find: ["tim", "search"],
  cai: ["setup", "install", "thiet"],
  setup: ["cai", "thiet"],
  install: ["cai", "setup"],
  luu: ["save", "backup"],
  save: ["luu", "backup"],
  mic: ["micro", "microphone"],
  micro: ["mic", "microphone"],
  offline: ["ngoai", "tuyen", "mang"],
  voice: ["giong"],
  giong: ["voice", "doc"],
  cloud: ["cloudflare", "dam", "may"],
  cloudflare: ["cloud", "worker"],
  worker: ["cloudflare", "cloud"],
  phone: ["dien", "thoai", "mobile"],
  mobile: ["dien", "thoai", "phone"],
  record: ["ghi", "am"],
};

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

export const prefixMatch = (word: string, term: string) => word === term || (term.length >= 4 && (word.startsWith(term) || term.startsWith(word)) && Math.min(word.length, term.length) >= 4);

/** The question's words plus their synonyms. Synonym words are weaker, so they are returned separately. */
export function expandTerms(query: string): { terms: string[]; extra: string[] } {
  const terms = [...new Set(tokenize(query))];
  const extra = new Set<string>();
  for (const term of terms) for (const word of SYNONYMS[term] ?? []) if (!terms.includes(word)) extra.add(word);
  return { terms, extra: [...extra] };
}

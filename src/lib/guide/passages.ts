import { expandTerms, prefixMatch, tokenize } from "./tokenize.ts";

type PageLike = { id: string; title: string; keywords: string[]; body: string };

/** A small piece of a guide page. It keeps its page's title and keywords so it can be found on its own. */
export type Passage = { id: string; pageId: string; title: string; keywords: string[]; text: string };

const STEP = /^\d+\.\s/;
const MAX_CHARS = 320;
const MAX_STEPS = 3;

/** Cut each page into passages: the opening text, then groups of up to 3 steps, then each closing paragraph. */
export function buildPassages(pages: readonly PageLike[]): Passage[] {
  const passages: Passage[] = [];
  for (const page of pages) {
    let chunk: string[] = [];
    let steps = 0;
    let n = 0;
    const flush = () => {
      if (!chunk.length) return;
      passages.push({ id: `${page.id}#${n++}`, pageId: page.id, title: page.title, keywords: page.keywords, text: chunk.join("\n") });
      chunk = [];
      steps = 0;
    };
    for (const line of page.body.split("\n").map((item) => item.trim()).filter(Boolean)) {
      const isStep = STEP.test(line);
      const afterSteps = !isStep && steps > 0;
      const full = chunk.join("\n").length + line.length > MAX_CHARS || (isStep && steps >= MAX_STEPS);
      if (afterSteps || (full && chunk.length)) flush();
      chunk.push(line);
      if (isStep) steps += 1;
    }
    flush();
  }
  return passages;
}

/** Words from the title and keywords count three times as much as the passage's own words. */
function weightedTokens(passage: Passage): string[] {
  const strong = tokenize(`${passage.title} ${passage.keywords.join(" ")}`);
  return [...strong, ...strong, ...strong, ...tokenize(passage.text)];
}

export type Hit = { passage: Passage; score: number; coverage: number };

/** BM25-style search over passages. Synonyms count for a third of a direct word. Returns the best `limit` passages, best first. */
export function searchPassages(query: string, passages: readonly Passage[], limit = 3): Hit[] {
  const { terms, extra } = expandTerms(query);
  if (!terms.length) return [];
  const docs = passages.map((passage) => ({ passage, tokens: weightedTokens(passage) }));
  const average = docs.reduce((sum, doc) => sum + doc.tokens.length, 0) / Math.max(docs.length, 1);
  const k1 = 1.4;
  const b = 0.6;
  const weighted = [...terms.map((term) => ({ term, weight: 1 })), ...extra.map((term) => ({ term, weight: 1 / 3 }))];
  const idfOf = (df: number) => Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
  const dfOf = new Map(weighted.map(({ term }) => [term, docs.filter((doc) => doc.tokens.some((word) => prefixMatch(word, term))).length]));
  // A word that no passage contains is the strongest sign the question is about something else, so it counts as the rarest word.
  const wanted = terms.reduce((sum, term) => sum + idfOf(dfOf.get(term) ?? 0), 0);
  const scored = docs.map(({ passage, tokens }) => {
    let score = 0;
    let found = 0;
    for (const { term, weight } of weighted) {
      const df = dfOf.get(term) ?? 0;
      if (!df) continue;
      const tf = tokens.filter((word) => prefixMatch(word, term)).length;
      const idf = idfOf(df);
      score += weight * idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * tokens.length) / average)));
      if (tf > 0 && weight === 1) found += idf;
    }
    return { passage, score, coverage: wanted > 0 ? found / wanted : 0 };
  });
  return scored.filter((item) => item.score > 0).sort((a, b2) => b2.score - a.score).slice(0, limit);
}

/** Below either number the assistant says it has no guide, instead of guessing. Coverage is the share of the question's words, weighted by how rare they are, that the passage contains. */
export const MIN_SCORE = 2.5;
export const MIN_COVERAGE = 0.4;

/** The best passages for a question, best first, at most `limit`. Empty when nothing is a good match. */
export function answerPassageList(query: string, passages: readonly Passage[], limit = 3, minScore = MIN_SCORE, minCoverage = MIN_COVERAGE): Passage[] {
  return searchPassages(query, passages, 6)
    .filter((hit) => hit.score >= minScore && hit.coverage >= minCoverage)
    .slice(0, limit)
    .map((hit) => hit.passage);
}

/** Weaker matches, used only as follow-up suggestions: some overlap with the question, but below the answer bar. */
export const RELATED_MIN_SCORE = 1;
export const RELATED_MIN_COVERAGE = 0.2;

/** Pages related to the question but not already shown, best first, at most `limit`. */
export function relatedPageIds(query: string, passages: readonly Passage[], excludeIds: readonly string[] = [], limit = 3): string[] {
  const ids: string[] = [];
  for (const hit of searchPassages(query, passages, 12)) {
    if (hit.score < RELATED_MIN_SCORE || hit.coverage < RELATED_MIN_COVERAGE) continue;
    if (excludeIds.includes(hit.passage.pageId) || ids.includes(hit.passage.pageId)) continue;
    ids.push(hit.passage.pageId);
    if (ids.length >= limit) break;
  }
  return ids;
}

/** The page whose title is exactly this text (what a title click or a topic chip sends), if any. */
export function pageIdByTitle(pages: readonly PageLike[], title: string): string | null {
  const wanted = title.trim().toLowerCase();
  return pages.find((page) => page.title.trim().toLowerCase() === wanted)?.id ?? null;
}

/** Pages for the best passages, best first, at most `limit`. */
export function answerPageIds(query: string, passages: readonly Passage[], limit = 2, minScore = MIN_SCORE, minCoverage = MIN_COVERAGE): string[] {
  const ids: string[] = [];
  for (const passage of answerPassageList(query, passages, 6, minScore, minCoverage)) {
    if (!ids.includes(passage.pageId)) ids.push(passage.pageId);
    if (ids.length >= limit) break;
  }
  return ids;
}

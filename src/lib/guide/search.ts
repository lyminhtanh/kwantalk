import { answerPageIds, answerPassageList, buildPassages, pageIdByTitle, relatedPageIds, type Passage } from "./passages.ts";

export type GuideAction = { label: string; href: string };
export type GuidePage = { id: string; title: string; keywords: string[]; actions: GuideAction[]; body: string };

type LoadedGuide = { pages: GuidePage[]; passages: Passage[] };

let cached: Promise<LoadedGuide> | null = null;

/** Guide pages load lazily (own chunk), only when the assistant is opened or searched — not in the home initial JS (perf gate). */
export function loadGuide(): Promise<LoadedGuide> {
  cached ??= import("./pages.json").then((mod) => {
    const pages = mod.default as GuidePage[];
    return { pages, passages: buildPassages(pages) };
  });
  return cached;
}

export async function loadGuidePages(): Promise<GuidePage[]> {
  return (await loadGuide()).pages;
}

/** The guide pages that answer a question, found through their best passages. Empty when no passage is a good match. */
export async function answerGuide(query: string, limit = 2): Promise<GuidePage[]> {
  const { pages, passages } = await loadGuide();
  return answerPageIds(query, passages, limit).map((id) => pages.find((page) => page.id === id)).filter((page): page is GuidePage => Boolean(page));
}

/** Weaker matches as follow-up chips: related pages the answer itself did not show. */
export async function relatedGuide(query: string, excludeIds: readonly string[] = [], limit = 3): Promise<GuidePage[]> {
  const { pages, passages } = await loadGuide();
  return relatedPageIds(query, passages, excludeIds, limit).map((id) => pages.find((page) => page.id === id)).filter((page): page is GuidePage => Boolean(page));
}

/** The page with exactly this title, for title clicks and topic chips. */
export async function guidePageByTitle(title: string): Promise<GuidePage | null> {
  const { pages } = await loadGuide();
  const id = pageIdByTitle(pages, title);
  return pages.find((page) => page.id === id) ?? null;
}

/** The passages a model may use to answer a question: the same ones the page cards come from. */
export async function answerPassages(query: string, limit = 3): Promise<Passage[]> {
  const { passages } = await loadGuide();
  return answerPassageList(query, passages, limit);
}

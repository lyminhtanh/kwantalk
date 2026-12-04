import pagesJson from "./pages.json";
import { answerPageIds, answerPassageList, buildPassages, type Passage } from "./passages.ts";

export type GuideAction = { label: string; href: string };
export type GuidePage = { id: string; title: string; keywords: string[]; actions: GuideAction[]; body: string };

export const GUIDE_PAGES = pagesJson as GuidePage[];

const PASSAGES = buildPassages(GUIDE_PAGES);

/** The guide pages that answer a question, found through their best passages. Empty when no passage is a good match. */
export function answerGuide(query: string, limit = 2): GuidePage[] {
  return answerPageIds(query, PASSAGES, limit).map((id) => GUIDE_PAGES.find((page) => page.id === id)).filter((page): page is GuidePage => Boolean(page));
}

/** The passages a model may use to answer a question: the same ones the page cards come from. */
export function answerPassages(query: string, limit = 3): Passage[] {
  return answerPassageList(query, PASSAGES, limit);
}

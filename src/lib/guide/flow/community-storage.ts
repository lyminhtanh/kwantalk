import { COMMUNITY_STEPS, type CommunityState, INITIAL_COMMUNITY } from "./community-types.ts";

export const COMMUNITY_STORAGE_KEY = "kwankii:guide-flow:community";

/**
 * Read the saved position. Anything unreadable or from another version starts over, and so does a search or a
 * half-done call, since their results and answers are gone.
 */
export function loadCommunity(raw: string | null): { state: CommunityState; reset: boolean } {
  if (!raw) return { state: INITIAL_COMMUNITY, reset: false };
  try {
    const value = JSON.parse(raw) as Partial<CommunityState> | null;
    const ok =
      value?.v === 1 &&
      typeof value.step === "string" && (COMMUNITY_STEPS as readonly string[]).includes(value.step) &&
      (value.flow === null || value.flow === "publish" || value.flow === "unpublish" || value.flow === "search") &&
      typeof value.error === "string" && typeof value.message === "string" && typeof value.lessonId === "string" &&
      Array.isArray(value.results);
    if (!ok) return { state: INITIAL_COMMUNITY, reset: true };
    if (value.flow === "search" || value.step === "working") return { state: INITIAL_COMMUNITY, reset: false };
    return { state: { ...INITIAL_COMMUNITY, ...value } as CommunityState, reset: false };
  } catch {
    return { state: INITIAL_COMMUNITY, reset: true };
  }
}

export const saveCommunity = (state: CommunityState) => JSON.stringify(state);

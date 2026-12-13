// Enrich draft providers (ADR 0150), lazy-loaded only when the enrich flow
// generates drafts so this code stays out of the home initial JS (perf gate).
import { aiReviewAvailable, REVIEW_MESSAGES, reviewLines } from "../../ai-review.ts";
import { createBrowserTranslator, translatorAvailability } from "../../browser-translate.ts";
import { readCloudConfig } from "../../speech/cloud.ts";

export type EnrichDrafters = {
  draftViaWorker: (lines: { id: number; en: string; vi: string }[]) => Promise<{ id: number; vi: string; reason?: string }[] | null>;
  draftViaBrowser: (texts: string[]) => Promise<(string | null)[] | null>;
};

export function enrichDrafters(langPair: () => { practice: string; meaning: string } | undefined): EnrichDrafters {
  return {
    draftViaWorker: async (lines) => {
      const config = readCloudConfig();
      if (!aiReviewAvailable(config)) return null;
      const outcome = await reviewLines(config, lines);
      // Surface the failure reason instead of collapsing to null, so the caller can
      // tell the user AI was unreachable (offline/unauthorized/outdated/quota/error)
      // rather than silently keeping the old translation as the draft.
      if (outcome.status !== "ok") throw new Error(outcome.status === "quota" ? "Hết hạn mức AI miễn phí hôm nay. Thử lại sau." : REVIEW_MESSAGES[outcome.status]);
      return outcome.suggestions.map((s) => ({ id: s.id, vi: s.vi, reason: s.reason }));
    },
    draftViaBrowser: async (texts) => {
      const pair = langPair() ?? { practice: "en", meaning: "vi" };
      const availability = await Promise.race([
        translatorAvailability(pair.practice, pair.meaning),
        new Promise<null>((r) => setTimeout(() => r(null), 5000)),
      ]);
      if (availability !== "available") return null;
      const translator = await createBrowserTranslator(pair.practice, pair.meaning);
      if (!translator) return null;
      try {
        return await Promise.all(texts.map((text) => translator.translate(text).catch(() => null)));
      } finally {
        translator.destroy?.();
      }
    },
  };
}

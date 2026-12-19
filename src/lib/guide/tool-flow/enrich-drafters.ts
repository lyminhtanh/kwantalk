// Enrich draft providers (ADR 0150), lazy-loaded only when the enrich flow
// generates drafts so this code stays out of the home initial JS (perf gate).
import { aiReviewAvailable, REVIEW_MESSAGES, reviewLines } from "../../ai-review.ts";
import { createBrowserTranslator, translatorAvailability } from "../../browser-translate.ts";
import { readCloudConfig } from "../../speech/cloud.ts";

export type EnrichDrafters = {
  draftViaWorker: (lines: { id: number; en: string; vi: string }[]) => Promise<{ id: number; vi: string; reason?: string }[] | null>;
  draftViaBrowser: (texts: string[]) => Promise<(string | null)[] | null>;
};

const WORKER_TIMEOUT_MS = 25000;
const BROWSER_TIMEOUT_MS = 15000;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

export function enrichDrafters(langPair: () => { practice: string; meaning: string } | undefined): EnrichDrafters {
  return {
    draftViaWorker: async (lines) => {
      const config = readCloudConfig();
      if (!aiReviewAvailable(config)) return null;
      // r2-C N1: never hang forever on "Đang xử lý…" — a slow/dead Worker times out with a named error.
      const outcome = await withTimeout(reviewLines(config, lines), WORKER_TIMEOUT_MS, null);
      if (!outcome) throw new Error("Máy chủ AI không trả lời kịp (quá 25 giây). Kiểm tra mạng rồi thử lại, hoặc bấm Hủy để dừng.");
      // Surface the failure reason instead of collapsing to null, so the caller can
      // tell the user AI was unreachable (offline/unauthorized/outdated/quota/error)
      // rather than silently keeping the old translation as the draft.
      if (outcome.status !== "ok") throw new Error(outcome.status === "quota" ? "Hết hạn mức AI miễn phí hôm nay. Thử lại sau." : REVIEW_MESSAGES[outcome.status]);
      return outcome.suggestions.map((s) => ({ id: s.id, vi: s.vi, reason: s.reason }));
    },
    draftViaBrowser: async (texts) => {
      const pair = langPair() ?? { practice: "en", meaning: "vi" };
      const availability = await withTimeout(translatorAvailability(pair.practice, pair.meaning), 5000, null).catch(() => null);
      if (availability !== "available") return null;
      const translator = await withTimeout(createBrowserTranslator(pair.practice, pair.meaning), BROWSER_TIMEOUT_MS, null).catch(() => null);
      if (!translator) return null;
      try {
        return await Promise.all(texts.map((text) => withTimeout(translator.translate(text), BROWSER_TIMEOUT_MS, null).catch(() => null)));
      } finally {
        translator.destroy?.();
      }
    },
  };
}

import { CloudConfig, normalizeWorkerUrl } from "./speech/cloud";

// AI review of pasted lessons through the learner's own Worker (ADR 0013). The AI only suggests.

export type ReviewLine = { id: number; en: string; vi: string };
export type Suggestion = { id: number; en: string; vi: string; reason: string };
export type ReviewStatus = "ok" | "offline" | "unauthorized" | "outdated" | "quota" | "error";
export type ReviewOutcome = { status: ReviewStatus; suggestions: Suggestion[]; checked: number };

/** Limits the Worker accepts in one call. */
export const MAX_LINES = 30;
export const MAX_CHARS = 4000;
const FIELD_MAX = 500;
const TIMEOUT_MS = 60_000;

/** The AI controls are shown only when the cloud voice is on and the Worker is set up. */
export function aiAvailable(config: CloudConfig): boolean {
  return config.enabled && Boolean(normalizeWorkerUrl(config.url)) && config.key.length > 0;
}

/** Cuts lines into calls the Worker accepts. Long fields are cut to the limit the Worker checks. */
export function chunkLines(lines: ReviewLine[]): ReviewLine[][] {
  const chunks: ReviewLine[][] = [];
  let current: ReviewLine[] = [];
  let chars = 0;
  for (const line of lines) {
    const fitted = { id: line.id, en: line.en.slice(0, FIELD_MAX), vi: line.vi.slice(0, FIELD_MAX) };
    const size = fitted.en.length + fitted.vi.length;
    if (current.length && (current.length >= MAX_LINES || chars + size > MAX_CHARS)) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(fitted);
    chars += size;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

type RawResult = { id?: unknown; ok?: unknown; en?: unknown; vi?: unknown; reason?: unknown };

/** Reads the Worker's answer. Only lines that need a fix become suggestions, and every field is checked again here. */
export function readSuggestions(body: unknown, sent: Set<number>): Suggestion[] {
  const results = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  const out: Suggestion[] = [];
  for (const item of results as RawResult[]) {
    if (typeof item?.id !== "number" || !sent.has(item.id) || item.ok !== false) continue;
    const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, FIELD_MAX) : "");
    out.push({ id: item.id, en: text(item.en), vi: text(item.vi), reason: text(item.reason).slice(0, 200) });
  }
  return out;
}

/** Asks the Worker to review the lines, one call per chunk. Stops at the first problem and keeps what it has. */
export async function reviewLines(config: CloudConfig, lines: ReviewLine[], signal?: AbortSignal): Promise<ReviewOutcome> {
  const outcome: ReviewOutcome = { status: "ok", suggestions: [], checked: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { ...outcome, status: "offline" };
  const base = normalizeWorkerUrl(config.url);
  if (!base) return { ...outcome, status: "error" };
  for (const chunk of chunkLines(lines)) {
    try {
      const response = await fetch(`${base}/ai/review`, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ lines: chunk }),
        signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 401) return { ...outcome, status: "unauthorized" };
      // A Worker deployed before this feature answers 404 for the route.
      if (response.status === 404) return { ...outcome, status: "outdated" };
      if (response.status === 429) return { ...outcome, status: "quota" };
      if (!response.ok) return { ...outcome, status: "error" };
      outcome.suggestions.push(...readSuggestions(await response.json(), new Set(chunk.map((line) => line.id))));
      outcome.checked += chunk.length;
    } catch (error) {
      console.error("AI review failed", error);
      return { ...outcome, status: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error" };
    }
  }
  return outcome;
}

export const REVIEW_MESSAGES: Record<Exclude<ReviewStatus, "ok">, string> = {
  offline: "Đang ngoại tuyến nên chưa nhờ AI kiểm tra được.",
  unauthorized: "App key không đúng. Kiểm tra lại trong Cài đặt, mục Cloudflare của bạn.",
  outdated: "Worker của bạn cần cập nhật để dùng AI. Chạy lại script cài giọng đám mây một lần, địa chỉ và app key giữ nguyên.",
  quota: "Hết hạn mức AI miễn phí hôm nay. Thử lại sau 00:00 UTC.",
  error: "AI chưa kiểm tra được lúc này. Thử lại sau.",
};

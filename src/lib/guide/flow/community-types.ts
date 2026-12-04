import type { DirectoryEntry, PublishMeta, ReportReason } from "../../community.ts";

/** Results shown per page of a search. */
export const PAGE_SIZE = 5;

export type CommunityFlow = "publish" | "unpublish" | "search";
export const COMMUNITY_STEPS = ["idle", "blocked", "pick", "confirm", "working", "done", "failed", "results", "reason"] as const;
export type CommunityStep = (typeof COMMUNITY_STEPS)[number];

/** Saved on the device between visits (the search flow is not kept: its results go stale). */
export type CommunityState = {
  v: 1;
  flow: CommunityFlow | null;
  step: CommunityStep;
  /** Why the flow stopped, or what was wrong with the last tap. */
  error: string;
  /** What just happened, such as "Added …". */
  message: string;
  lessonId: string;
  query: string;
  level: string;
  offset: number;
  total: number;
  results: DirectoryEntry[];
  reportKey: string;
};

export const INITIAL_COMMUNITY: CommunityState = { v: 1, flow: null, step: "idle", error: "", message: "", lessonId: "", query: "", level: "", offset: 0, total: 0, results: [], reportKey: "" };

export type CommunityEvent =
  | { type: "START_PUBLISH" }
  | { type: "START_UNPUBLISH" }
  | { type: "START_SEARCH"; query: string; level: string }
  | { type: "CHOOSE"; lessonId: string }
  | { type: "CONFIRM"; rights: boolean; meta: PublishMeta }
  | { type: "MORE" }
  | { type: "IMPORT"; key: string }
  | { type: "REPORT"; key: string }
  | { type: "REASON"; reason: ReportReason; note: string }
  | { type: "BACK" }
  | { type: "CANCEL" };

export type Readiness = "ok" | "no-worker" | "no-kv" | "offline" | "rejected";

/** Everything outside the flow. The flow calls these only for a tap the learner made; tests replace them. */
export type CommunityServices = {
  readiness: () => Promise<Readiness>;
  directoryReady: () => boolean;
  /** Puts the lesson on the learner's Worker and tells the Directory. `registered` is false if only the second part failed. */
  publish: (lessonId: string, meta: PublishMeta) => Promise<{ title: string; registered: boolean }>;
  unpublish: (lessonId: string) => Promise<{ title: string; registered: boolean }>;
  search: (query: string, level: string, offset: number) => Promise<{ items: DirectoryEntry[]; total: number }>;
  importEntry: (entry: DirectoryEntry) => Promise<"added" | "already">;
  report: (key: string, reason: ReportReason, note: string) => Promise<void>;
};

/** A short Vietnamese message for a failed call. `error` is an ApiError-like object with `status` and `code`. */
export function describeFailure(error: unknown): string {
  const { status, code } = (error ?? {}) as { status?: number; code?: string };
  if (code === "offline" || code === "network") return "Không có mạng hoặc máy chủ không trả lời. Bạn thử lại sau.";
  if (code === "no_directory") return "App này chưa có địa chỉ Directory nên chưa tìm được bài cộng đồng.";
  if (code === "no_worker") return "Bạn chưa cài Worker. Gõ “cài cloudflare từng bước” để cài.";
  if (status === 401) return "Worker từ chối app key. Kiểm tra lại secret APP_KEY.";
  if (status === 403) return "Worker hoặc Directory từ chối yêu cầu từ app này.";
  if (status === 501) return "Worker chưa gắn KV tên LESSONS nên chưa đăng bài được.";
  if (status === 409 || code === "too_many_lessons") return "Worker đã có 100 bài công khai. Hãy gỡ bớt một bài rồi đăng lại.";
  if (status === 413) return "Bài quá lớn để đăng (tối đa 64 kB).";
  if (status === 429) return "Bạn thao tác nhiều quá. Thử lại sau một lúc.";
  if (code === "bad_address" || code === "bad_lesson") return "Bài này không đọc được hoặc địa chỉ không hợp lệ.";
  if (status === 404) return "Không tìm thấy. Bài có thể vừa bị gỡ.";
  return "Có lỗi, bạn thử lại sau.";
}

import { tokenize } from "../tokenize.ts";

export type CommunityIntent = "publish" | "unpublish" | "search";

/** Reads "đăng bài", "gỡ bài" and "tìm bài ..." from a typed message. Anything else is a plain question. */
export function matchCommunityIntent(text: string): CommunityIntent | null {
  const words = new Set(tokenize(text));
  const about = words.has("bai") || words.has("lesson") || words.has("lessons") || (words.has("cong") && words.has("dong")) || words.has("community");
  if (words.has("unpublish") || (words.has("go") && words.has("bai")) || (words.has("ngung") && words.has("dang"))) return "unpublish";
  if ((words.has("tim") || words.has("find") || words.has("search")) && about) return "search";
  if (words.has("publish") || (words.has("dang") && words.has("bai")) || (words.has("chia") && words.has("se") && words.has("bai"))) return "publish";
  return null;
}

/** True for a message about the learning diary, such as "nhật ký", "diary" or "dòng thời gian". */
export function matchDiaryIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  return words.has("diary") || words.has("timeline")
    || (words.has("nhat") && words.has("ky"))
    || (words.has("dong") && words.has("thoi") && words.has("gian"));
}

export type DriveSyncIntent = "drive" | "generic";

/** Reads "đồng bộ google drive" as the Drive route and a bare "đồng bộ" as a route choice. */
export function matchDriveSyncIntent(text: string): DriveSyncIntent | null {
  const words = new Set(tokenize(text));
  if (words.has("drive")) return "drive";
  if (words.has("google") && (words.has("dong") || words.has("bo") || words.has("sync"))) return "drive";
  if (((words.has("dong") && words.has("bo")) || words.has("sync")) && words.size <= 5) return "generic";
  return null;
}

/** True for a message about turning language-pair vaults (Ngăn bài) on or off, such as "bật ngăn bài" or "nhiều ngôn ngữ". */
export function matchVaultIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  return words.has("vault") || words.has("vaults") || words.has("ngan") || words.has("multi")
    || (words.has("nhieu") && words.has("ngon") && words.has("ngu"));
}

/** True for a message that asks for the terminal script setup itself, such as "cài bằng script". It jumps straight to the script path, skipping the method choice. */
export function wantsScriptSetup(text: string): boolean {
  const words = new Set(tokenize(text));
  return words.has("script") && (words.has("cai") || words.has("install") || words.has("setup") || words.has("dung") || words.has("use"));
}

/** True for a message that asks to be walked through the Cloudflare setup, such as "cài cloudflare từng bước". Plain questions go to the guide pages. */
export function wantsStepByStepSetup(text: string): boolean {
  const words = new Set(tokenize(text));
  const stepByStep = (words.has("tung") && words.has("buoc")) || (words.has("step") && words.has("by"));
  const aboutCloudflare = ["cloudflare", "worker", "cloud", "dam", "giong"].some((word) => words.has(word));
  return stepByStep && aboutCloudflare;
}

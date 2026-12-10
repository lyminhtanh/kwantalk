import { parseRecentChangesJson, type RecentChange } from "./recent-changes.ts";
// Build metadata injected at build time via next.config.ts env (ADR 0077/0078).
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "dev";
export const BUILD_COMMIT = process.env.NEXT_PUBLIC_BUILD_COMMIT || "dev";
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME || "";
export const BUILD_MODE = process.env.NODE_ENV || "development";
export const hasCommit = BUILD_COMMIT !== "dev" && BUILD_COMMIT.length >= 7;
const TZ = "Asia/Ho_Chi_Minh";
export function formatBuildDate(iso: string = BUILD_TIME): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}
export function formatBuildDateTime(iso: string = BUILD_TIME): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso || "";
  return `${new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(d)} (Asia/Ho_Chi_Minh)`;
}
export function appVersionLine(): string {
  const date = formatBuildDate();
  const parts = [`KwanTalk · v${APP_VERSION}`];
  if (hasCommit) parts.push(`(${BUILD_COMMIT.slice(0, 7)})`);
  if (date) parts.push(date);
  return parts.join(" · ");
}

/** ADR 0078: recent changes baked at build time from git log (empty when unavailable). */
export const APP_RECENT_CHANGES: RecentChange[] = parseRecentChangesJson(process.env.NEXT_PUBLIC_RECENT_CHANGES);

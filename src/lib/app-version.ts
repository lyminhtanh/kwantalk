import { BRAND_NAME } from "./brand.ts";
import { parseRecentChangesJson, type RecentChange } from "./recent-changes.ts";
import pkg from "../../package.json" with { type: "json" };

const version: string = pkg.version;

export const APP_NAME = BRAND_NAME;
export const APP_VERSION = version;
export const APP_GIT_SHA = process.env.NEXT_PUBLIC_GIT_SHA ?? "";
export const APP_BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? "";
/** ADR 0077: recent changes baked at build time from `git log` (empty when unavailable). */
export const APP_RECENT_CHANGES: RecentChange[] = parseRecentChangesJson(process.env.NEXT_PUBLIC_RECENT_CHANGES);

/** Format an ISO build time as dd/mm/yyyy HH:mm in Asia/Ho_Chi_Minh; empty input stays empty. */
export function formatBuildTime(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

/** Join the non-empty segments with " · " so missing sha/build time leave no stray separators. */
export function appVersionLine(versionLabel: string, sha: string, buildTime: string): string {
  return [APP_NAME, versionLabel, sha, formatBuildTime(buildTime)].filter(Boolean).join(" · ");
}

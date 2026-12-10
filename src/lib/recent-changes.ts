// ADR 0078: the recent-changes list is generated at build time from `git log`
// (see next.config.ts) and baked into NEXT_PUBLIC_RECENT_CHANGES as JSON.
// These pure helpers parse that log / JSON so the logic is unit-testable.

export interface RecentChange {
  sha: string;
  date: string; // yyyy-mm-dd
  title: string;
}

export const MAX_RECENT_CHANGES = 20;

const TITLE_PREFIX = /^(?:feat|fix|chore|docs?|style|refactor|perf|test|build|ci|revert)(?:\([^)]*\))?!?:\s*/i;
const PR_SUFFIX = /\s*\(#\d+\)\s*$/;

/** Strip a conventional-commit prefix and trailing PR number, keeping the rest verbatim. */
export function cleanChangeTitle(title: string): string {
  return title.trim().replace(PR_SUFFIX, "").replace(TITLE_PREFIX, "").trim();
}

function isMergeTitle(title: string): boolean {
  return /^merge\b/i.test(title.trim());
}

/**
 * Parse `git log --pretty=format:%h%x1f%ad%x1f%s --date=short` output
 * (unit-separator delimited lines). Merge commits are dropped; at most
 * `limit` entries are kept, in log order.
 */
export function parseGitLog(text: string, limit = MAX_RECENT_CHANGES): RecentChange[] {
  const out: RecentChange[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const [sha = "", date = "", ...rest] = line.split("\u001f");
    const rawTitle = rest.join("\u001f").trim();
    if (!sha.trim() || !rawTitle || isMergeTitle(rawTitle)) continue;
    const title = cleanChangeTitle(rawTitle);
    if (!title) continue;
    out.push({ sha: sha.trim(), date: date.trim(), title });
    if (out.length >= limit) break;
  }
  return out;
}

/** Parse the NEXT_PUBLIC_RECENT_CHANGES JSON baked at build time; anything malformed becomes []. */
export function parseRecentChangesJson(raw: string | undefined): RecentChange[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is RecentChange => Boolean(item) && typeof item === "object"
        && typeof (item as RecentChange).sha === "string"
        && typeof (item as RecentChange).date === "string"
        && typeof (item as RecentChange).title === "string"
        && (item as RecentChange).title.trim() !== "")
      .map((item) => ({ sha: item.sha, date: item.date, title: item.title }))
      .slice(0, MAX_RECENT_CHANGES);
  } catch {
    return [];
  }
}

import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import type { NextConfig } from "next";
import { parseGitLog, parseRecentChangesJson } from "./src/lib/recent-changes.ts";

// ADR 0077: bake the 20 most recent non-merge commits into the client bundle
// so the Settings version line can open a "recent changes" popup. A preset
// NEXT_PUBLIC_RECENT_CHANGES (tests/fixtures) wins; without a deep .git
// checkout (shallow dev) the list simply stays empty.
function recentChangesJson(): string {
  if (process.env.NEXT_PUBLIC_RECENT_CHANGES) {
    return JSON.stringify(parseRecentChangesJson(process.env.NEXT_PUBLIC_RECENT_CHANGES));
  }
  if (!existsSync(new URL(".git", import.meta.url))) return "[]";
  try {
    const log = execSync("git log -60 --no-merges --pretty=format:%h%x1f%ad%x1f%s --date=short", { encoding: "utf8" });
    return JSON.stringify(parseGitLog(log));
  } catch {
    return "[]";
  }
}

const isPagesStatic = process.env.PAGES_STATIC === "1";
const pagesBasePath = process.env.PAGES_BASE_PATH ?? "/kwantalk";

const nextConfig: NextConfig = {
  ...(isPagesStatic
    ? {
        output: "export" as const,
        basePath: pagesBasePath,
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : { output: "standalone" as const }),
  // shortcut: static export does not support Cache Components yet, so those two flags are Vercel-only; re-enable for export when Next supports it.
  ...(isPagesStatic ? {} : { cacheComponents: true, partialPrefetching: true }),
  // Exposed so the client registers the service worker under the same base this build used (ADR 0043).
  env: {
    NEXT_PUBLIC_APP_BASE_PATH: isPagesStatic ? pagesBasePath.replace(/\/$/, "") : "",
    NEXT_PUBLIC_GIT_SHA: (process.env.GITHUB_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7),
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
    NEXT_PUBLIC_RECENT_CHANGES: recentChangesJson(),
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

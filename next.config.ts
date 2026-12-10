import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseGitLog, parseRecentChangesJson } from "./src/lib/recent-changes.ts";
import type { NextConfig } from "next";

const isPagesStatic = process.env.PAGES_STATIC === "1";
const pagesBasePath = process.env.PAGES_BASE_PATH ?? "/kwantalk";

// Build metadata for the Settings version footer (ADR 0077, ADR 0046): tag v* wins over package.json.
// Commit mirrors scripts/build-pwa.mjs buildVersion() (GITHUB_SHA -> git short HEAD -> "dev").
const pkgVersion = (() => { try { return JSON.parse(readFileSync("package.json", "utf8")).version as string; } catch { return "dev"; } })();
const tagName = process.env.GITHUB_REF_NAME ?? "";
const appVersion = /^v\d/.test(tagName) ? tagName.slice(1) : pkgVersion || "dev";
const buildCommit = (() => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12);
  try { return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { encoding: "utf8" }).trim() || "dev"; } catch { return "dev"; }
})();
const buildTime = new Date().toISOString();
// ADR 0078: bake 20 recent non-merge commits for the version popup. Preset env (tests) wins; no .git -> [].
const recentChangesJson = (() => {
  if (process.env.NEXT_PUBLIC_RECENT_CHANGES) return JSON.stringify(parseRecentChangesJson(process.env.NEXT_PUBLIC_RECENT_CHANGES));
  if (!existsSync(new URL(".git", import.meta.url))) return "[]";
  try { return JSON.stringify(parseGitLog(execFileSync("git", ["log", "-60", "--no-merges", "--pretty=format:%h%x1f%ad%x1f%s", "--date=short"], { encoding: "utf8" }))); } catch { return "[]"; }
})();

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
  env: { NEXT_PUBLIC_APP_BASE_PATH: isPagesStatic ? pagesBasePath.replace(/\/$/, "") : "", NEXT_PUBLIC_APP_VERSION: appVersion, NEXT_PUBLIC_BUILD_COMMIT: buildCommit, NEXT_PUBLIC_BUILD_TIME: buildTime, NEXT_PUBLIC_RECENT_CHANGES: recentChangesJson },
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

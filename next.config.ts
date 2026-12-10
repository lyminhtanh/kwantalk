import type { NextConfig } from "next";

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

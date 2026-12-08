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

import type { NextConfig } from "next";

const isPagesStatic = process.env.PAGES_STATIC === "1";

const nextConfig: NextConfig = {
  ...(isPagesStatic
    ? {
        output: "export" as const,
        basePath: "/home-lab",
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

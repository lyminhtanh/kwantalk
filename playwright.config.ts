import { defineConfig } from "@playwright/test";

const port = process.env.E2E_PORT ?? "3100";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  use: { baseURL: `http://127.0.0.1:${port}` },
  // ADR 0072: default project keeps every spec at its existing viewport
  // behaviour; the geometry spec alone runs at three named widths so CI
  // grows by two short spec runs, not by multiplying the whole suite.
  projects: [
    { name: "chromium", testIgnore: ["**/viewport-geometry.spec.ts"] },
    {
      name: "geometry-mobile",
      testMatch: "viewport-geometry.spec.ts",
      use: { viewport: { width: 390, height: 844 } },
    },
    {
      name: "geometry-tablet",
      testMatch: "viewport-geometry.spec.ts",
      use: { viewport: { width: 768, height: 1024 } },
    },
    {
      name: "geometry-desktop",
      testMatch: "viewport-geometry.spec.ts",
      use: { viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `NEXT_PUBLIC_GOOGLE_CLIENT_ID=kwankii-e2e-client npm run build && npx next start -H 127.0.0.1 -p ${port}`,
    url: `http://127.0.0.1:${port}/my-lessons`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});

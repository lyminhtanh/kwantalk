import { defineConfig } from "@playwright/test";

const port = process.env.E2E_PORT ?? "3100";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command: `NEXT_PUBLIC_GOOGLE_CLIENT_ID=kwankii-e2e-client npm run build && npx next start -H 127.0.0.1 -p ${port}`,
    url: `http://127.0.0.1:${port}/my-lessons`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});

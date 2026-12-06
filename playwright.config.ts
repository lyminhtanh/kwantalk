import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  use: { baseURL: "http://127.0.0.1:3100" },
  webServer: {
    command: "NEXT_PUBLIC_GOOGLE_CLIENT_ID=kwankii-e2e-client npm run build && npx next start -H 127.0.0.1 -p 3100",
    url: "http://127.0.0.1:3100/my-lessons",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});

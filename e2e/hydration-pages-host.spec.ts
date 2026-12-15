import { test, expect } from "@playwright/test";

// Regression: on intermediary deploy hosts (pages.dev / github.io) the settings
// page read window.location.hostname during the first render, so SSR rendered
// nothing while the client rendered the local-folder sync section — React
// hydration error #418 (args[]=HTML) in production. Load the built app under
// such a hostname (requests proxied to the local test server) and assert no
// pageerror on home, library and settings.
test("no hydration #418 on an intermediary deploy hostname", async ({ browser }) => {
  const ctx = await browser.newContext();
  await ctx.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname.endsWith(".pages.dev") || url.hostname.endsWith(".github.io")) {
      const res = await fetch(`http://127.0.0.1:${process.env.E2E_PORT ?? "3100"}${url.pathname}${url.search}`);
      await route.fulfill({
        status: res.status,
        contentType: res.headers.get("content-type") ?? "text/html",
        body: Buffer.from(await res.arrayBuffer()),
      });
    } else {
      await route.continue();
    }
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  for (const path of ["/", "/my-lessons", "/settings"]) {
    await page.goto(`https://kwantalk.pages.dev${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
  }
  expect(errors.filter((m) => m.includes("#418"))).toEqual([]);
  expect(errors).toEqual([]);
  await ctx.close();
});

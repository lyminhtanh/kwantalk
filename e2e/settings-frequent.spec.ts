import { expect, test } from "@playwright/test";

// R6 longterm: frequent shortcuts sit at the top of Settings and reuse the TOC
// anchors (cloud voice section + sync/backup group).
test("settings frequent chips jump to cloud voice and sync/backup", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByTestId("settings-frequent-label")).toBeVisible();
  await page.getByTestId("settings-frequent-sync").click();
  await expect(page.locator("#settings-data")).toBeInViewport();
  await page.getByTestId("settings-frequent-cloud").click();
  await expect(page.locator("#settings-cloud")).toBeInViewport();
  // Exactly one anchor to the data group (frequent chip replaces the TOC duplicate).
  await expect(page.locator('.settings-toc a[href="#settings-data"]')).toHaveCount(1);
});

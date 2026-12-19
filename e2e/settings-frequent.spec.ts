import { expect, test } from "@playwright/test";

// R6 longterm: frequent shortcuts sit at the top of Settings and reuse the TOC
// anchors (cloud voice section + sync/backup group).
// ADR 0037/0182: the cloud chip (and its #settings-cloud anchor) exist only
// when a valid Worker is configured; the data chip is always present.
test("settings frequent chips jump to cloud voice and sync/backup", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByTestId("settings-frequent-label")).toBeVisible();
  await page.getByTestId("settings-frequent-sync").click();
  await expect(page.locator("#settings-data")).toBeInViewport();
  // fresh profile: no valid Worker -> no cloud chip, no cloud anchor
  await expect(page.getByTestId("settings-frequent-cloud")).toHaveCount(0);
  await expect(page.locator("#settings-cloud")).toHaveCount(0);
  // exactly one anchor to the data group (frequent chip replaces the TOC duplicate)
  await expect(page.locator('.settings-toc a[href="#settings-data"]')).toHaveCount(1);

  // with a valid Worker saved, the cloud card + chip + anchor appear
  await page.evaluate(() => localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: false, url: "https://worker.test", key: "test-key", storeClips: true })));
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("settings-frequent-cloud")).toBeVisible();
  await page.getByTestId("settings-frequent-cloud").click();
  await expect(page.locator("#settings-cloud")).toBeInViewport();
  await expect(page.getByTestId("cf-toggle")).toBeVisible();
});

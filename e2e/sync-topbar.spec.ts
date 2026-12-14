import { expect, test } from "@playwright/test";

test("local-folder backend shows top-bar sync icon; error has cross badge, no toast, tap goes to settings", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kwankii.sync.v1", JSON.stringify({ backend: "local-folder", audioEnabled: false }));
  });
  await page.goto("/");
  const cloud = page.getByTestId("drive-cloud");
  await expect(cloud).toBeVisible({ timeout: 15_000 });
  await expect(cloud).toHaveAttribute("data-backend", "local-folder");
  await expect(cloud).toContainText("Thư mục máy");
  // Auto-sync with no folder handle lands in error: red cross badge, settings link, no toast spam.
  await expect(page.getByTestId("sync-error-badge")).toBeVisible({ timeout: 15_000 });
  await expect(cloud).toHaveAttribute("aria-label", /thư mục máy lỗi/i);
  await expect(page.locator(".toast")).toHaveCount(0);
  await cloud.click();
  await expect(page).toHaveURL(/\/settings/i);
});

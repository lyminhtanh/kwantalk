import { expect, test } from "@playwright/test";

test("local-folder backend shows top-bar sync icon; error is a grant button (no navigation, no toast)", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("kwankii.sync.v1", JSON.stringify({ backend: "local-folder", audioEnabled: false }));
    // Seed a mock (method-less) folder handle so sync lands in the error state deterministically.
    const req = indexedDB.open("kwankii-local-folder", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("handles")) req.result.createObjectStore("handles", { keyPath: "key" });
    };
    req.onsuccess = () => {
      req.result.transaction("handles", "readwrite").objectStore("handles").put({
        key: "dir",
        handle: { kind: "directory", name: "mock-folder" },
      });
    };
  });
  await page.goto("/");
  const cloud = page.getByTestId("drive-cloud");
  await expect(cloud).toBeVisible({ timeout: 15_000 });
  await expect(cloud).toHaveAttribute("data-backend", "local-folder");
  await expect(cloud).toContainText("Thư mục máy");
  // Auto-sync with a permission-less handle lands in error: red cross badge, no toast spam.
  await expect(page.getByTestId("sync-error-badge")).toBeVisible({ timeout: 15_000 });
  await expect(cloud).toHaveAttribute("aria-label", /mất quyền.*cấp lại quyền/i);
  await expect(page.locator(".toast")).toHaveCount(0);
  // Folder error must be a button that runs the grant flow in place — never a Settings link.
  await expect(cloud).toHaveAttribute("aria-label", /bấm để cấp lại quyền/i);
  expect(await cloud.evaluate((el) => el.tagName)).toBe("BUTTON");
  await cloud.click();
  // Grant attempt runs (syncing -> error again with the mock handle) without navigating away.
  await expect(page.getByTestId("sync-error-badge")).toBeVisible({ timeout: 15_000 });
  expect(page.url()).toMatch(/\/(kwantalk)?\/?$/);
  await expect(page.locator(".toast")).toHaveCount(0);
});

import { expect, Page, test } from "@playwright/test";

// Hold IndexedDB open() pending so hydration never completes: the page must
// show skeletons, never the false "no lessons" empty state.
async function stallIndexedDb(page: Page) {
  await page.addInitScript(() => {
    const fake = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    indexedDB.open = (() => fake) as unknown as typeof indexedDB.open;
  });
}

test("home shows skeleton instead of empty flash before hydration", async ({ page }) => {
  await stallIndexedDb(page);
  await page.goto("/");
  await expect(page.getByTestId("home-skeleton")).toBeVisible();
  await expect(page.getByTestId("sample-lesson")).toHaveCount(0);
});

test("library shows skeleton, not the empty state, before hydration", async ({ page }) => {
  await stallIndexedDb(page);
  await page.goto("/my-lessons");
  await expect(page.getByTestId("library-skeleton")).toBeVisible();
});

test("schedule opens offline from the precached shell", async ({ page, context }) => {
  await page.goto("/schedule");
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await page.goto("/schedule");
  await expect(page.locator("main")).toBeVisible();
  await context.setOffline(false);
});

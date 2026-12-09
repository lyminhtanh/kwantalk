import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

const KEY = "pimsleur.custom-lessons.v1";

test("after sample completes, Home shows the prominent create-first CTA instead of empty state", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await expect(page.getByTestId("sample-lesson")).toBeVisible();
  await expect.poll(async () => page.evaluate((key) => (localStorage.getItem(key) ?? "").includes('kwankii-sample-v1'), KEY), { timeout: 15_000 }).toBe(true);
  await page.evaluate((key) => {
    const store = JSON.parse(localStorage.getItem(key) ?? "{}");
    for (const l of store.lessons ?? []) if (l.sample || l.id === "kwankii-sample-v1") l.completed = true;
    localStorage.setItem(key, JSON.stringify(store));
  }, KEY);
  await page.reload();
  await expect(page.getByTestId("sample-lesson")).toHaveCount(0, { timeout: 15_000 });
  const cta = page.getByTestId("sample-done-cta");
  await expect(cta).toBeVisible();
  await expect(cta.getByText("Tạo bài đầu tiên của bạn")).toBeVisible();
  const box = await cta.locator("a.home-first-cta").boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(52);
  await cta.locator("a.home-first-cta").click();
  await expect(page).toHaveURL(/\/import/);
});

test("recent lesson on Home plays immediately on its play button, details link kept separate", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await expect(page.getByTestId("sample-lesson")).toBeVisible();
  await expect.poll(async () => page.evaluate((key) => (localStorage.getItem(key) ?? "").includes('kwankii-sample-v1'), KEY), { timeout: 15_000 }).toBe(true);
  await page.evaluate((key) => {
    const store = JSON.parse(localStorage.getItem(key) ?? "{}");
    const sample = (store.lessons ?? []).find((l: { sample?: boolean; id?: string }) => l.sample || l.id === "kwankii-sample-v1");
    if (!sample) throw new Error("no sample");
    store.lessons.push({ ...structuredClone(sample), id: "own-e2e-1", sample: false, title: "Bài riêng E2E", completed: false, currentIndex: 0 });
    localStorage.setItem(key, JSON.stringify(store));
  }, KEY);
  await page.reload();
  const card = page.getByTestId("recent-lesson").first();
  await expect(card).toContainText("Bài riêng E2E");
  await expect(card.getByRole("link", { name: /Chi tiết/ })).toBeVisible();
  await card.locator("button.play-fab").click();
  await expect(page.getByRole("dialog", { name: /Bài riêng E2E/ })).toBeVisible({ timeout: 15_000 });
});

test("home is usable at 390px: sample-seeded CTA flow has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  await page.goto("/");
  await expect(page.getByTestId("sample-lesson")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

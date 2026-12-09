import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

const KEY = "pimsleur.custom-lessons.v1";

function pair(id: string, english: string, vietnamese: string) {
  return { id, english, vietnamese, difficult: false };
}

const sampleLesson = {
  id: "kwankii-sample-v1",
  title: "Bài mẫu",
  createdAt: "2026-01-01T00:00:00.000Z",
  pairs: [
    pair("p1", "I would like a cup of coffee.", "Tôi muốn một tách cà phê."),
    pair("p2", "Thank you very much.", "Cảm ơn bạn rất nhiều."),
  ],
  currentIndex: 0,
  completed: false,
  sample: true,
};

async function seedStore(page: import("@playwright/test").Page, lessons: unknown[]) {
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, value);
  }, { key: KEY, value: JSON.stringify({ version: 1, lessons }) });
}

test("after sample completes, Home shows the prominent create-first CTA instead of empty state", async ({ page }) => {
  await stubSpeech(page);
  await seedStore(page, [{ ...sampleLesson, completed: true }]);
  await page.goto("/");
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
  await seedStore(page, [
    sampleLesson,
    { ...sampleLesson, id: "own-e2e-1", sample: false, title: "Bài riêng E2E", completed: false },
  ]);
  await page.goto("/");
  // ADR 0051: nhãn ở Học nói rõ đích đến là Thư viện bài học, khác khoá với Lịch ôn.
  const viewAllLessons = page.getByRole("link", { name: "Xem tất cả bài học" });
  await expect(viewAllLessons).toBeVisible();
  await expect(viewAllLessons).toHaveAttribute("href", "/my-lessons");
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

import { expect, test } from "@playwright/test";
import { makeShareLink } from "../src/lib/share-link";

function shareUrl(origin: string, sentenceCount: number): string {
  const pairs = Array.from({ length: sentenceCount }, (_, index) => ({
    id: `pair-${index + 1}`,
    english: `English sentence ${index + 1}.`,
    vietnamese: `Vietnamese sentence ${index + 1}.`,
    difficult: false,
  }));
  const link = makeShareLink(origin, {
    id: "share-scroll",
    title: "Share scroll test",
    pairs,
    createdAt: new Date(0).toISOString(),
    currentIndex: 0,
    completed: false,
  });
  if (!link) throw new Error("Could not create share URL fixture");
  return link.replace(origin, "");
}

test("shared lesson close navigates to the library from a direct entry", async ({ page }) => {
  const link = makeShareLink("http://127.0.0.1:3214", {
    id: "direct-entry", title: "Direct entry", pairs: [{ id: "pair-1", english: "Hello.", vietnamese: "Xin chào.", difficult: false }],
    createdAt: new Date(0).toISOString(), currentIndex: 0, completed: false,
  });
  if (!link) throw new Error("Could not create direct-entry share link");
  await page.goto(link.replace("http://127.0.0.1:3214", ""));
  await expect(page.getByRole("dialog", { name: "Direct entry" })).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  await expect(page).toHaveURL(/\/my-lessons$/);
  await expect(page.getByRole("heading", { name: "Thư viện" })).toBeVisible();
});

test("shared lesson loads a long link, scrolls on mobile, and keeps play targets touch-sized", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(shareUrl("http://127.0.0.1:3214", 24));

  const sharePage = page.getByRole("dialog", { name: "Share scroll test" });
  await expect(sharePage).toBeVisible();
  const shareBody = sharePage.locator(".share-body");
  const firstSentence = sharePage.getByTestId("share-pair-0");
  const lastSentence = sharePage.getByTestId("share-pair-23");

  await expect(lastSentence).toBeAttached();
  const bodyMetrics = await shareBody.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    overflowY: getComputedStyle(element).overflowY,
  }));
  expect(bodyMetrics.overflowY).toBe("auto");
  expect(bodyMetrics.scrollHeight).toBeGreaterThan(bodyMetrics.clientHeight);

  await lastSentence.scrollIntoViewIfNeeded();
  await expect(lastSentence).toBeInViewport();
  const playBox = await lastSentence.getByRole("button").boundingBox();
  expect(playBox!.width).toBeGreaterThanOrEqual(48);
  expect(playBox!.height).toBeGreaterThanOrEqual(48);

  await firstSentence.scrollIntoViewIfNeeded();
  await expect(firstSentence).toBeInViewport();
});

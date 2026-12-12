import { expect, test } from "@playwright/test";
import GUIDE_PAGES from "../src/lib/guide/pages.json";

test("guide opening at 390px shows 3 samples + at most 4 primary chips; the rest hide behind Việc khác and Xem thêm", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();

  for (const question of ["Làm sao chuyển bài sang máy khác?", "Cài giọng đám mây miễn phí", "Ôn câu khó là gì?"]) {
    await expect(panel.getByRole("button", { name: question, exact: true })).toBeVisible();
  }

  // Primary chips: Tìm bài cộng đồng + Đồng bộ Drive always; Cài giọng đám mây and Đăng bài are conditional.
  await expect(panel.getByRole("button", { name: "Tìm bài cộng đồng", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Đồng bộ Drive", exact: true })).toBeVisible();
  expect(await panel.locator(".chip.action:visible").count()).toBeLessThanOrEqual(4);

  // Secondary actions are hidden until Việc khác.
  await expect(panel.getByRole("button", { name: "Ngăn bài theo ngôn ngữ", exact: true })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Lịch ôn", exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Việc khác", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Ngăn bài theo ngôn ngữ", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Lịch ôn", exact: true })).toBeVisible();

  // Topics: relabelled summary, first 6 only, Xem thêm reveals all 13.
  await expect(panel.getByText("Xem tất cả chủ đề", { exact: true })).toBeVisible();
  await panel.getByText("Xem tất cả chủ đề", { exact: true }).click();
  const topics = panel.locator(".guide-topics .chip");
  await expect(topics).toHaveCount(7); // 6 topics + Xem thêm
  await topics.first().scrollIntoViewIfNeeded();
  await panel.getByRole("button", { name: "Xem thêm", exact: true }).click();
  await expect(topics).toHaveCount(GUIDE_PAGES.length);
});

test("mobile sheet at 360px: scrim blocks tap-through and closes, chips stay one scrollable row, send reads enabled only with text (ADR 0153)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();

  // Chips: one row, horizontally scrollable, no wrap misalignment.
  const row = panel.locator(".guide-chips").first();
  const overflowX = await row.evaluate((el) => getComputedStyle(el).overflowX);
  expect(overflowX).toBe("auto");
  const chipTops = await row.locator(".chip").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(chipTops).size).toBe(1);

  // Send: disabled while empty, primary-token enabled once text is typed.
  const send = panel.getByRole("button", { name: "Hỏi", exact: true });
  await expect(send).toBeDisabled();
  const disabledBg = await send.evaluate((el) => getComputedStyle(el).backgroundColor);
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("cách đồng bộ Drive");
  await expect(send).toBeEnabled();
  const enabledBg = await send.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(enabledBg).not.toBe(disabledBg);

  // Scrim tap closes the sheet (and blocks the page below while open).
  await page.getByTestId("guide-scrim").click({ position: { x: 180, y: 20 } });
  await expect(panel).toHaveCount(0);
});

import { expect, test } from "@playwright/test";

test("reopening the assistant scrolls to the last message and names its origin screen (ADR 0154)", async ({ page }) => {
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  const box = panel.getByLabel("Câu hỏi cho trợ lý");
  await box.fill("Làm sao chuyển bài sang máy khác?");
  await box.press("Enter");
  await expect(page.getByTestId("guide-backup")).toBeVisible();
  await expect(panel.getByTestId("guide-context")).toContainText("Hội thoại từ màn Bài của tôi");

  await panel.getByRole("button", { name: "Đóng trợ lý" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await expect(page.getByTestId("guide-backup")).toBeVisible();
  await page.waitForTimeout(600);
  const metrics = await panel.locator(".guide-list").evaluate((el) => ({ top: el.scrollTop, bottom: el.scrollHeight - el.clientHeight }));
  expect(Math.abs(metrics.top - metrics.bottom)).toBeLessThanOrEqual(4);
});

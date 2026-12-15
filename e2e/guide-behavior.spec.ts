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

test("assistant modal: labelled pill with status dot, scrim click and Escape from the input close the sheet", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const pill = page.getByRole("button", { name: "Mở trợ lý hướng dẫn" });
  await expect(pill).toContainText("Trợ lý");
  const dotWidth = await pill.evaluate((el) => getComputedStyle(el, "::after").width);
  expect(dotWidth).not.toBe("auto");
  await pill.click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();
  // Input font must be >=16px (audit B-mobile #4) via the input token.
  const fontSize = await panel.getByLabel("Câu hỏi cho trợ lý").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(16);
  // Escape while focus is inside the textarea closes the sheet (B-mobile #3 / A-desktop VĐ-1).
  await panel.getByLabel("Câu hỏi cho trợ lý").click();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  // Scrim click closes too (B-mobile #2 / A-desktop VĐ-6).
  await pill.click();
  await expect(panel).toBeVisible();
  await page.getByTestId("guide-scrim").click({ position: { x: 5, y: 5 } });
  await expect(panel).toHaveCount(0);
});

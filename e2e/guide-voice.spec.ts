import { expect, test } from "@playwright/test";
import { stubRecognition } from "./fixtures/speech";

test("guide mic fills the question box with heard words and does not send", async ({ page }) => {
  await stubRecognition(page, "làm sao chuyển bài");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const box = page.getByLabel("Câu hỏi cho trợ lý");
  await page.getByRole("button", { name: "Nhập câu hỏi bằng giọng nói" }).click();
  await expect(box).toHaveValue("làm sao chuyển bài", { timeout: 10_000 });
  // Not sent: no user bubble with that text in the chat yet.
  await expect(page.locator(".guide-bubble.me")).toHaveCount(0);
});

import { expect, test } from "@playwright/test";

test("guide tool flow creates a lesson from pasted text after confirmation, offline", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("tạo bài mới từ văn bản dán");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");

  const card = panel.getByTestId("tool-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-mode", "create");

  // Empty paste: stays in collect with an error, nothing written.
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card.getByRole("alert")).toContainText("Chưa có câu nào");

  await card.getByLabel("Các câu của bài mới").fill("Hello world | Xin chào\nGood morning | Chào buổi sáng");
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card).toHaveAttribute("data-step", "confirm");
  await expect(card).toContainText("2 câu");

  // Cancelling at confirm writes nothing.
  await card.getByRole("button", { name: "Để sau" }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("dialog", { name: "Trợ lý hướng dẫn" }).getByLabel("Câu hỏi cho trợ lý").waitFor();

  // Redo and confirm: lesson is written and done offers Mở bài.
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("tạo bài mới từ văn bản dán");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  const card2 = panel.getByTestId("tool-card");
  await card2.getByLabel("Các câu của bài mới").fill("Hello world | Xin chào\nGood morning | Chào buổi sáng");
  await card2.getByRole("button", { name: "Xem tóm tắt" }).click();
  await card2.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card2).toHaveAttribute("data-step", "done");
  await expect(card2.getByRole("button", { name: "Mở bài" })).toBeVisible();
  await card2.getByRole("link", { name: "Về thư viện" }).click();
  await expect(page.getByText("Hello world", { exact: false }).first()).toBeVisible();
});

import { expect, test } from "@playwright/test";

// ADR 0152: the suggestion chips must not vanish after the first answer —
// a pinned row above the input stays visible and clickable across turns.
test("suggestion chips stay above the input and clickable after two questions", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  const bar = panel.getByTestId("guide-suggestions-bar");

  // First question via the input box.
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("Ôn câu khó là gì?");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  await expect(panel.locator(".guide-bubble.me")).toHaveCount(1);

  // The pinned chip row is back above the input and has a usable chip.
  await expect(panel.getByText("Mình tìm thấy", { exact: false }).first()).toBeVisible();
  await expect(panel.locator(".guide-thinking")).toHaveCount(0);
  await expect(bar).toBeVisible();
  const chip = bar.getByRole("button").first();
  await expect(chip).toBeVisible();
  const chipTitle = (await chip.textContent())?.trim();
  expect(chipTitle).toBeTruthy();

  // Second question via the pinned chip: still works, row still there.
  await chip.click();
  await expect(panel.locator(".guide-bubble.me")).toHaveCount(2);
  await expect(panel.locator(".guide-bubble.me").last()).toContainText(chipTitle ?? "");
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button").first()).toBeVisible();
});

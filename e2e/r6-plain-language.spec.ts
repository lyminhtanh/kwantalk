import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

// R6 plain language (R5 points 1, 4, 5): home sample button is a demoted
// secondary with its own purpose label; player chips name themselves in
// plain words; the pause transport button carries a visible word.
test("R6: home hierarchy + player chips/pause speak plainly", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const primary = page.locator(".home-start-here");
  await expect(primary).toBeVisible();
  const sampleBtn = page.getByTestId("sample-lesson").locator("button.play-fab");
  await expect(sampleBtn).toContainText("Nghe bài mẫu trước");
  await expect(sampleBtn).not.toContainText("Bắt đầu ở đây");
  // exactly one primary-styled CTA on the fresh home
  await expect(page.locator(".btn.primary")).toHaveCount(1);

  await sampleBtn.click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-rate")).toHaveText("1× · Vừa", { timeout: 15_000 });
  await expect(stage.getByTestId("stage-sleep")).toContainText("Hẹn giờ tắt: Tắt");
  const pause = stage.getByRole("button", { name: "Tạm dừng nhanh" });
  await expect(pause).toBeVisible({ timeout: 15_000 });
  await expect(pause).toContainText("Tạm dừng");
});

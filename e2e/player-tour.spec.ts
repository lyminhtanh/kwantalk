import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

/** Open the sample lesson stopped on the stage (play, exit to mini, reopen). */
async function openStoppedStage(page: import("@playwright/test").Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByRole("button", { name: "Thoát" })).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  await page.getByTestId("mini-player").getByRole("button", { name: /Mở trình phát/ }).click();
  return page.getByRole("dialog");
}

test("player tour: first visit shows coachmarks, skip persists and never reshows", async ({ page }) => {
  await stubSpeech(page);
  const stage = await openStoppedStage(page);
  const tour = page.getByTestId("player-tour");
  await expect(tour).toBeVisible({ timeout: 15_000 });
  await expect(tour).toContainText("Bấm nút Phát"); // ADR 0176 corrected: no stale "round middle button" copy
  await page.getByTestId("player-tour-next").click();
  await expect(tour).toContainText("Ổn hoặc Chưa ổn"); // ADR 0176: real controls, no hold wording anywhere
  await page.getByTestId("player-tour-next").click();
  await expect(tour).toContainText("Cài đặt phát");
  await page.getByTestId("player-tour-skip").click();
  await expect(tour).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("kwankii.playerTourSeen.v1"))).toBe("1");
  // Reopen the player: seen tour never reshows on its own.
  await stage.getByRole("button", { name: "Thoát" }).click();
  await page.getByTestId("mini-player").getByRole("button", { name: /Mở trình phát/ }).click();
  await expect(page.getByRole("dialog").getByTestId("stage-settings")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("player-tour")).toHaveCount(0);
});

test("player tour: done path and both replay entries (Cài đặt phát + trợ lý chip)", async ({ page }) => {
  await stubSpeech(page);
  const stage = await openStoppedStage(page);
  const tour = page.getByTestId("player-tour");
  await expect(tour).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("player-tour-next").click();
  await page.getByTestId("player-tour-next").click();
  await page.getByTestId("player-tour-done").click();
  await expect(tour).toHaveCount(0);

  // Replay from Cài đặt phát.
  await stage.getByTestId("stage-settings").click();
  await stage.getByTestId("stage-tour-replay").click();
  await expect(tour).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("player-tour-skip").click();
  await expect(tour).toHaveCount(0);

  // Replay from the trợ lý (chatbot) chip: closes chat, opens the player, restarts the tour.
  await stage.getByRole("button", { name: "Thoát" }).click();
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await page.getByTestId("guide-player-tour-replay").click();
  await expect(page.getByTestId("player-tour")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("player-tour")).toContainText("Bấm nút Phát");
});

test("tour shows only before first play and never during the grade window (ADR 0176)", async ({ page }) => {
  await stubSpeech(page);
  const stage = await openStoppedStage(page);
  const tour = page.getByTestId("player-tour");
  await expect(tour).toBeVisible({ timeout: 15_000 });
  await expect(tour).toContainText("Bấm nút Phát");
  // Start playback: the tour hides immediately and stays hidden in grade.
  await stage.locator(".play-fab").first().click();
  await expect(tour).toBeHidden({ timeout: 15_000 });
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("player-tour")).toHaveCount(0);
});

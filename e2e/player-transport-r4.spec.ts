import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

// R4 (crossplatform #1/#3, longterm #3/#4): first play must not be blocked by
// the mic-consent wall; transport controls carry visible text labels; the
// speed chip is a single readout; the Repeat chip explains its scope; the
// desktop stage fills the viewport.

test("player starts without mic wall and transport has visible labels", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage).toBeVisible({ timeout: 15_000 });
  // No microphone consent dialog before the speaking exercise starts.
  await expect(stage.getByText("Bật micro để luyện nói?")).toHaveCount(0);
  // Visible text labels, not icon-only.
  await expect(stage.getByTestId("stage-prev")).toContainText("Trước");
  await expect(stage.getByTestId("stage-next")).toContainText("Sau");
  await expect(stage.getByTestId("stage-replay-sentence")).toContainText("Nghe lại");
  // Single clear speed readout (no duplicated word + value).
  await expect(stage.getByTestId("stage-rate")).toHaveText("1× · Vừa");
  // Repeat chip explains the scope popover in its own label.
  await expect(stage.getByTestId("stage-loop-sentence")).toContainText("chọn câu này hay cả bài");
});

test("desktop stage fills the viewport width", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage).toBeVisible({ timeout: 15_000 });
  const box = (await stage.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(1279);
  expect(box.x).toBeLessThanOrEqual(1);
});

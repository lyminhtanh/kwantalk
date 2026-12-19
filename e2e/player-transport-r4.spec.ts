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

test("ADR 0175/0182: grade window is compact and nav stays tappable above the stage", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage).toBeVisible({ timeout: 15_000 });
  // ADR 0182: bottom nav stays visible/tappable above the open stage (was
  // hidden by ADR 0175) — a tab tap collapses to the mini-player instead.
  await expect(page.getByTestId("main-nav")).toBeVisible();
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 25_000 });
  // No long grade hint paragraph during the grade window.
  await expect(stage.getByTestId("self-grade-hint")).toHaveCount(0);
  // Secondary transport chips absent during grade (incl. held state via reveal transport).
  await expect(stage.getByTestId("reveal-transport").getByTestId("stage-loop-sentence")).toHaveCount(0);
  await expect(stage.getByTestId("reveal-transport").getByTestId("stage-rate")).toHaveCount(0);
  await expect(stage.getByTestId("reveal-transport").getByTestId("stage-sleep")).toHaveCount(0);
  // Kept controls remain.
  await expect(stage.getByTestId("stage-prev")).toBeVisible();
  await expect(stage.getByTestId("stage-next")).toBeVisible();
  await expect(stage.getByTestId("stage-replay-sentence")).toBeVisible();
  await expect(stage.getByTestId("grade-pause-toggle")).toHaveCount(0); // ADR 0176: text pause button removed; keep-to-pause toggles
  // Grade once -> window ends -> secondary chips return on the next transport.
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(stage.getByTestId("stage-rate")).toBeVisible({ timeout: 15_000 });
});

test("ADR 0175: grade row visible without scroll at 390x640 and body scroll does not move it", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage).toBeVisible({ timeout: 15_000 });
  const grade = stage.getByTestId("self-grade");
  await expect(grade).toBeVisible({ timeout: 25_000 });
  const before = (await grade.boundingBox())!;
  expect(before.y + before.height).toBeLessThanOrEqual(640);
  // Scrolling the body must not move the grade row.
  await page.evaluate(() => { document.querySelector(".player-body")?.scrollTo(0, 9999); });
  await page.waitForTimeout(300);
  const after = (await grade.boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(2);
  await expect(grade.getByRole("button", { name: "Ổn", exact: true })).toBeEnabled();
});

import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

// ADR 0176: the player tour was removed entirely by owner decision — no
// coachmark card, no replay entries in settings or the guide. Guide-chat's
// own onboarding flows are unaffected (they never render a player tour).

test("player tour does not exist: no card, no replay entries (ADR 0176)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await expect(page.getByTestId("guide-player-tour-replay")).toHaveCount(0);
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("player-tour")).toHaveCount(0);
  // ...and it stays absent through the grade window (the old overlay bug).
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("player-tour")).toHaveCount(0);
  await expect(stage.getByTestId("hold-chip")).toHaveCount(0);
  await expect(stage.getByTestId("hold-hint")).toHaveCount(0);
  await expect(stage.getByTestId("grade-pause-toggle")).toHaveCount(0);
});

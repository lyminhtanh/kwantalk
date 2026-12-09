import { expect, Page, test } from "@playwright/test";
import { endNextUtterance, stubHeldSpeech, stubSpeech } from "./fixtures/speech";

async function playSample(page: Page) {
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  return page.getByRole("dialog");
}

test("prompt text shows during the speaking pause by default", async ({ page }) => {
  await stubSpeech(page);
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  // ADR 0048: seconds left inside the countdown ring, not the ring alone.
  await expect(stage.getByTestId("speak-seconds-left")).toHaveText(/^Còn \d+ giây$/);
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
  // While playing, the settings chips are hidden (ADR 0045).
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
  await expect(stage.getByRole("button", { name: "Cài đặt phát" })).toHaveCount(0);
  // ADR 0050: the stage transport (prev/next + pause steppers) shows while
  // playing, below the body — it must not displace prompt text or countdown.
  await expect(stage.getByTestId("player-transport")).toBeVisible();
  await expect(stage.getByTestId("stage-next")).toBeVisible();
  // ADR 0057: the transport that shares this screen now labels the loop
  // toggle with a visible word ("Tự lặp"), so prompt text and the named
  // loop control are both readable without opening anything else.
  await expect(stage.getByTestId("stage-loop-sentence")).toContainText("Tự lặp");
});

test("the show-text toggle is not offered while playing; it appears when stopped", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ showPromptText: false })));
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await mini.getByRole("button", { name: "Mở trình phát Bài mẫu" }).click();
  const reopened = page.getByRole("dialog");
  await expect(reopened.getByRole("button", { name: "Cài đặt phát" })).toBeVisible();
  await reopened.getByRole("button", { name: "Cài đặt phát" }).click();
  const toggle = reopened.getByRole("button", { name: "Hiện chữ" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});

test("prompt text shows during the listening phase, before the speaking pause", async ({ page }) => {
  await stubHeldSpeech(page);
  const stage = await playSample(page);
  await expect(stage.getByText("Nghe…", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
  await expect(stage.getByText("Nói thành lời")).toHaveCount(0);
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
});

test("toggle off hides the prompt while listening and speaking", async ({ page }) => {
  await stubHeldSpeech(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ showPromptText: false })));
  const stage = await playSample(page);
  await expect(stage.getByText("Nghe…", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
  await endNextUtterance(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
});

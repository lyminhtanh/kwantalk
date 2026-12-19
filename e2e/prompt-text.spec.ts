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
  // toggle with a short visible word ("Tự lặp", ADR 0115 amending ADR 0061 so
  // the chip row fits one line at 390px; the full name stays the aria-label).
  await expect(stage.getByTestId("stage-loop-sentence")).toContainText("Lặp lại: chọn câu này hay cả bài"); // ADR 0167: chip opens the scope menu
  await expect(stage.getByTestId("hold-hint-early")).toHaveCount(0); // ADR 0099: no hold instruction before reveal (nothing to hold, no grade buttons yet)
  // ADR 0070: tapping the stage speed chip opens the direct picker overlay —
  // it must float above this screen without displacing prompt text/countdown,
  // and picking a rate closes it while the prompt stays put.
  await stage.getByTestId("stage-rate").click(); // ADR 0070: tap-only opens picker
  await expect(stage.getByTestId("stage-rate-picker")).toBeVisible();
  await expect(stage.getByTestId("prompt-text")).toBeVisible();
  await stage.getByTestId("stage-rate-option-1.25").click();
  await expect(stage.getByTestId("stage-rate-picker")).toHaveCount(0);
  await expect(stage.getByTestId("stage-rate")).toHaveText("1.25× · Nhanh");
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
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
  await expect(stage.getByText(/Đang phát — Câu/, { exact: false })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
  // ADR 0139: vi-first hides the English until the timer ends (model/reveal).
  await expect(stage.getByTestId("stage-en-listening")).toHaveCount(0);
  await expect(stage.getByText("Nói thành lời")).toHaveCount(0);
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
  await endNextUtterance(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("stage-en-speaking")).toHaveCount(0);
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
});

test("toggle off hides the prompt while listening and speaking", async ({ page }) => {
  await stubHeldSpeech(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ showPromptText: false })));
  const stage = await playSample(page);
  await expect(stage.getByText(/Đang phát — Câu/, { exact: false })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
  await endNextUtterance(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
});

test("no early hold hint on a touch (coarse pointer) context before reveal (ADR 0099)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await stubSpeech(page);
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("hold-hint-early")).toHaveCount(0); // ADR 0099: early hold hint removed; reveal wording tested in player-mini.spec.ts
  await context.close();
});

// ADR 0132: default practice order is vi-first (hear Vietnamese, say English).
// A legacy stored en-first without the explicit-choice flag is reverted to
// the default; only an explicit user choice keeps en-first.
test("legacy stored en-first without explicit choice reverts to vi-first (ADR 0132)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ practiceOrder: "en-first" })));
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
});

test("explicitly chosen en-first is kept (ADR 0132)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ practiceOrder: "en-first", practiceOrderExplicit: true })));
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("I would like a cup of coffee.");
});

// ADR 0133/R4: with speaking mode on and mic permission still undecided,
// first play must NOT ask for the microphone (audio starts immediately);
// permission is asked only when the speak step starts.
test("mic permission is asked at the speak step, not on first listen (ADR 0133/R4)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    localStorage.setItem("kwankii.settings.v1", JSON.stringify({ speaking: "local" }));
    const w = window as unknown as { __micCalls?: number };
    w.__micCalls = 0;
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: { query: async () => ({ state: "prompt", onchange: null }) },
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      writable: true,
      value: async () => {
        w.__micCalls = (w.__micCalls ?? 0) + 1;
        return { getTracks: () => [{ stop() {} }] };
      },
    });
  });
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  // By the speak step the microphone has been asked for.
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __micCalls?: number }).__micCalls ?? 0), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
});

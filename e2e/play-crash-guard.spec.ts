import { expect, Page, test } from "@playwright/test";

/**
 * ADR 0157: audit 2026-12-13 found pressing Play crashed the renderer under
 * Playwright's headless shell while full Chromium played fine — an environment
 * limit, not an app crash. The app-side guard: a speech backend that throws
 * synchronously at any probe/init point must surface as the normal
 * "Không phát được câu này" notice, never a blank/crashed page.
 */
async function stubThrowingSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    class Utter {
      text: string; lang = ""; voice: unknown = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    w.SpeechSynthesisUtterance = Utter;
    const boom = () => { throw new Error("headless speech backend boom"); };
    Object.defineProperty(window, "speechSynthesis", {
      value: { speak: boom, cancel: boom, getVoices: boom, addEventListener: boom, removeEventListener: boom },
      configurable: true,
    });
  });
}

test("ADR 0157: Play with a synchronously-throwing speech backend shows the playback-fail notice, page stays alive", async ({ page }) => {
  let crashed = false;
  page.on("crash", () => { crashed = true; });
  await stubThrowingSpeech(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  // First-listen mic consent may appear before playback; choose listen-only.
  const promptOff = page.getByTestId("speaking-prompt-off");
  if (await promptOff.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await promptOff.click();
  }
  await expect(page.getByText(/Không phát được câu này/)).toBeVisible({ timeout: 20_000 });
  expect(crashed).toBe(false);
  // Page is still responsive (not a frozen/blank renderer).
  await expect(page.getByTestId("sample-lesson")).toBeVisible();
});

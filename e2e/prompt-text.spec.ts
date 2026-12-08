import { expect, Page, test } from "@playwright/test";

async function stubSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    class Utter {
      text: string; lang = ""; voice: { voiceURI: string } | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    w.SpeechSynthesisUtterance = Utter;
    let pending: Utter | null = null;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) {
          pending = u;
          setTimeout(() => { if (pending === u) { pending = null; u.onend?.(); } }, 20);
        },
        cancel() { pending = null; },
        getVoices: () => [
          { voiceURI: "en-a", name: "Alice", lang: "en-US" },
          { voiceURI: "vi-a", name: "Linh", lang: "vi-VN" },
        ],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

// Like stubSpeech, but the utterance is held open until the test ends it, so the
// listening phase (model sentence still "playing") can be asserted on screen.
async function stubHeldSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    class Utter {
      text: string; lang = ""; voice: { voiceURI: string } | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    w.SpeechSynthesisUtterance = Utter;
    let pending: Utter | null = null;
    w.__hasPendingUtterance = () => pending !== null;
    w.__endPendingUtterance = () => {
      const utterance = pending;
      if (!utterance) return false;
      pending = null;
      utterance.onend?.();
      return true;
    };
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) { pending = u; },
        cancel() { pending = null; },
        getVoices: () => [
          { voiceURI: "en-a", name: "Alice", lang: "en-US" },
          { voiceURI: "vi-a", name: "Linh", lang: "vi-VN" },
        ],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

async function endNextUtterance(page: Page) {
  await expect.poll(async () => page.evaluate(() => (window as unknown as Record<string, () => boolean>).__hasPendingUtterance?.() ?? false), { timeout: 15_000 }).toBe(true);
  await page.evaluate(() => { (window as unknown as Record<string, () => boolean>).__endPendingUtterance?.(); });
}

async function playSample(page: Page) {
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  return page.getByRole("dialog");
}

test("prompt text shows during the speaking pause by default", async ({ page }) => {
  await stubSpeech(page);
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveAttribute("aria-pressed", "true");
});

test("turning the toggle on mid-lesson applies from the next sentence", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ showPromptText: false })));
  const stage = await playSample(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  const toggle = stage.getByRole("button", { name: "Hiện chữ" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  await expect(stage.locator("h2")).toContainText("câu 2/4", { timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Cho tôi xem thực đơn với?", { timeout: 15_000 });
});

test("prompt text shows during the listening phase, before the speaking pause", async ({ page }) => {
  await stubHeldSpeech(page);
  const stage = await playSample(page);
  await expect(stage.getByText("Nghe…", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Tôi muốn một tách cà phê.");
  await expect(stage.getByText("Nói thành lời")).toHaveCount(0);
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveAttribute("aria-pressed", "true");
});

test("toggle off hides the prompt while listening and toggling on mid-sentence applies from the next sentence", async ({ page }) => {
  await stubHeldSpeech(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ showPromptText: false })));
  const stage = await playSample(page);
  await expect(stage.getByText("Nghe…", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  const toggle = stage.getByRole("button", { name: "Hiện chữ" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  await endNextUtterance(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveCount(0);
  await stage.getByRole("button", { name: "Xong rồi" }).click();
  await endNextUtterance(page);
  await endNextUtterance(page);
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 15_000 });
  await stage.getByTestId("self-grade").locator("button").last().click();
  await expect(stage.getByText("Nghe…", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Cho tôi xem thực đơn với?", { timeout: 15_000 });
  await expect(stage.getByText("Nói thành lời")).toHaveCount(0);
  await endNextUtterance(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("prompt-text")).toHaveText("Cho tôi xem thực đơn với?");
});

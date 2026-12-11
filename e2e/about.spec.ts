import { expect, Page, test } from "@playwright/test";

/** Speech completes instantly; the app never probes real recognition in tests. */
async function stubBrowser(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "Translator", { value: undefined, configurable: true });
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
        getVoices: () => [{ voiceURI: "en-a", name: "Alice", lang: "en-US" }],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

test("the about page presents the KwanTalk brand, palette and version", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/about");
  await page.waitForLoadState("networkidle");

  await expect(page.getByRole("heading", { name: "Nghe và nói, nhẹ như mây" })).toBeVisible();
  await expect(page.getByRole("main").getByText("KwanTalk", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tên" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Linh vật" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bảng màu" })).toBeVisible();
  await expect(page.getByText(/#8FE3CF/)).toBeVisible();
  await expect(page.getByText(/Phiên bản \d+\.\d+\.\d+/)).toBeVisible();
});

test("the contrast theme is selectable in settings and reaches the page", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");

  await page.getByRole("radio", { name: "Tương phản" }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("contrast");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(255, 255, 255)");
});

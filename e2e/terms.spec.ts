import { readFileSync } from "node:fs";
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

test("PO-L6: About links to /terms, which shows the VI text, the update date and the #privacy anchor", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/about");
  await page.waitForLoadState("networkidle");

  await page.getByRole("link", { name: "Điều khoản sử dụng" }).click();
  await expect(page).toHaveURL(/\/terms\/?$/);
  await expect(page.getByRole("heading", { name: "Điều khoản sử dụng KwanTalk" })).toBeVisible();
  await expect(page.getByTestId("terms-updated")).toHaveText("Cập nhật lần cuối: 08/12/2026");
  await expect(page.getByRole("heading", { name: "1. Dịch vụ là gì" })).toBeVisible();
  await expect(page.locator("#privacy")).toContainText("Quyền riêng tư");
  await expect(page.locator("body")).toContainText("không có analytics hay telemetry");
});

test("PO-L6: Settings links to /terms, and switching the UI to English switches the terms text", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");

  await page.locator('a[href="/terms"]').click();
  await expect(page).toHaveURL(/\/terms\/?$/);
  await expect(page.getByRole("heading", { name: "Điều khoản sử dụng KwanTalk" })).toBeVisible();

  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.getByRole("radio", { name: "English" }).click();
  await page.goto("/terms");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "KwanTalk Terms of Use" })).toBeVisible();
  await expect(page.getByTestId("terms-updated")).toHaveText("Last updated: 08/12/2026");
  await expect(page.locator("#privacy")).toContainText("Privacy");
  await expect(page.locator("body")).toContainText("no analytics or telemetry");
});

test("PO-L6: /terms is listed in the service worker PAGES", async () => {
  const sw = readFileSync("public/sw.js", "utf8");
  const pagesLine = sw.split("\n").find((line) => line.startsWith("const PAGES")) ?? "";
  expect(pagesLine).toContain('"/terms"');
});

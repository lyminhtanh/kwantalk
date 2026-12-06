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
        getVoices: () => [{ voiceURI: "en-a", name: "Alice", lang: "en-US" }],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

async function enableDiary(page: Page) {
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await page.getByLabel("Câu hỏi cho trợ lý").fill("nhật ký");
  await page.getByRole("button", { name: "Hỏi", exact: true }).click();
  const card = page.getByTestId("diary-card");
  await card.getByRole("button", { name: "Bật Nhật ký" }).click();
  await expect(card.getByText(/Đã bật Nhật ký/)).toBeVisible();
  await card.getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Đóng trợ lý" }).click();
}

async function openToday(page: Page) {
  await page.getByRole("link", { name: "Nhật ký" }).click();
  const now = new Date();
  await page.locator(".diary-bar").first().click();
  await page.locator(".diary-bar").nth(now.getMonth()).click();
  await page.locator(".diary-bar").nth(now.getDate() - 1).click();
}

test("the assistant turns the diary tab on and a grade lands on today", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await enableDiary(page);
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  await openToday(page);
  await expect(page.getByText("I would like a cup of coffee.")).toBeVisible();
  await expect(page.getByText(/Ổn/)).toBeVisible();
});

test("a sentence left ungraded is logged as skipped", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await enableDiary(page);
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.locator("h2")).toContainText("câu 2/4", { timeout: 20_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  await openToday(page);
  await expect(page.getByText("Bỏ qua")).toBeVisible();
});

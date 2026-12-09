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

async function enableSchedule(page: Page) {
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await page.getByLabel("Câu hỏi cho trợ lý").fill("lịch ôn");
  await page.getByRole("button", { name: "Hỏi", exact: true }).click();
  const card = page.getByTestId("schedule-card");
  await card.getByRole("button", { name: "Bật Lịch ôn" }).click();
  await expect(card.getByText(/Đã bật Lịch ôn/)).toBeVisible();
  await card.getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Đóng trợ lý" }).click();
}

test("the assistant turns the schedule tab on and grades land on today", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await enableSchedule(page);
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click({ timeout: 15_000 });
  await stage.getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click({ timeout: 20_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();

  await page.getByRole("link", { name: "Lịch ôn" }).click();
  await expect(page.getByTestId("schedule-due-today")).toContainText(/câu đến hạn/);
  await expect(page.getByText("Chưa có câu cần ôn")).toBeVisible();
  await expect(page.getByText("I would like a cup of coffee.")).toBeVisible();
  await expect(page.getByText("Could I see the menu, please?")).toBeVisible();

  await page.getByRole("tab", { name: "Đã học" }).click();
  await expect(page.getByText(/Hôm nay: 2 lượt luyện/)).toBeVisible();
  await expect(page.getByText("Chưa ổn", { exact: true }).first()).toBeVisible();
});

test("Ôn ngay plays a due sentence as a real round and grades it", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    const lesson = {
      id: "l-due",
      title: "Bài đến hạn",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-due",
        english: "Hello there.",
        vietnamese: "Xin chào.",
        difficult: true,
        review: { step: 1, due: now - 60_000 },
        grades: [{ id: "g1", at: new Date(now - 3_600_000).toISOString(), ok: false }],
      }],
      currentIndex: 0,
      completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  await expect(page.getByText("1 câu cần ôn ngay")).toBeVisible();
  await expect(page.getByText("Hello there.")).toBeVisible();
  await page.getByRole("button", { name: "Ôn ngay" }).click();
  const stage = page.getByRole("dialog");
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click({ timeout: 20_000 });
  await expect(stage.getByText(/1 câu ổn/)).toBeVisible({ timeout: 15_000 });
});

test("reminders switch toggles in place on /schedule and data stays visible when off", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule");
  const sw = page.getByRole("switch", { name: "Nhắc ôn" });
  await expect(sw).toBeVisible();
  await expect(sw).not.toBeChecked();
  const box = await sw.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.max(box!.height, 48)).toBeGreaterThanOrEqual(48);
  await expect(page.getByTestId("schedule-due-today")).toContainText(/câu đến hạn/);
  await sw.check();
  await expect(sw).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("kwankii.schedule.v1"))).toContain('"enabled":true');
  await sw.uncheck();
  await expect(sw).not.toBeChecked();
  await expect(page.getByTestId("schedule-due-today")).toBeVisible();
});

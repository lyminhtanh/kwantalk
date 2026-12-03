import { expect, Page, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";

/** Stub speech and Translator at the browser boundary. Speech completes instantly; log is on window.__spoken. */
async function stubBrowser(page: Page, opts: { translator?: boolean } = { translator: true }) {
  await page.addInitScript((withTranslator) => {
    const w = window as unknown as Record<string, unknown>;
    w.__spoken = [] as string[];
    class Utter {
      text: string; lang = ""; onend: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    w.SpeechSynthesisUtterance = Utter;
    let pending: Utter | null = null;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) {
          (w.__spoken as string[]).push(`${u.lang}:${u.text}`);
          pending = u;
          setTimeout(() => { if (pending === u) { pending = null; u.onend?.(); } }, 20);
        },
        cancel() { pending = null; },
      },
    });
    if (!withTranslator) {
      Object.defineProperty(window, "Translator", { value: undefined, configurable: true });
    } else {
      w.Translator = {
        availability: async () => "available",
        create: async () => ({ translate: async (t: string) => `VI(${t})`, destroy() {} }),
      };
    }
  }, opts.translator ?? true);
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

async function createLesson(page: Page, title: string, lines: string) {
  await page.getByLabel("Tên bài", { exact: true }).first().fill(title);
  await page.getByLabel("Câu cần học").fill(lines);
  await page.getByRole("button", { name: /Xem và kiểm tra câu/ }).click();
}

test("create, translate, save, edit, play, pause/resume, complete, export, import", async ({ page }, testInfo) => {
  await stubBrowser(page);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Hệ số nghỉ").fill("0.1");

  // malformed lines: reported by number, save blocked, draft kept
  await createLesson(page, "Cafe", "Hello there.\n\nA | B | C\nI am fine. |\nThanks. | Cảm ơn.");
  await expect(page.locator(".error-box")).toContainText("Dòng 3");
  await expect(page.locator(".error-box")).toContainText("Dòng 4");
  await expect(page.getByRole("button", { name: /Lưu bài học/ })).toBeDisabled();

  // fix: mixed lines, blank ignored, duplicate kept
  await page.getByLabel("Câu cần học").fill("Hello there.\n\nHello there.\nThanks. | Cảm ơn.");
  await page.getByRole("button", { name: /Xem và kiểm tra câu/ }).click();
  await expect(page.getByLabel("Câu tiếng Anh 3")).toHaveValue("Thanks.");
  await expect(page.getByRole("button", { name: /Lưu bài học/ })).toBeDisabled();
  await page.getByRole("button", { name: "Dịch câu còn thiếu" }).click();
  await expect(page.getByLabel("Nghĩa tiếng Việt 1")).toHaveValue("VI(Hello there.)");
  await page.getByLabel("Nghĩa tiếng Việt 2").fill("Xin chào (sửa)");

  // required title
  await page.getByLabel("Tên bài", { exact: true }).first().fill("");
  await expect(page.getByRole("button", { name: /Lưu bài học/ })).toBeDisabled();
  await page.getByLabel("Tên bài", { exact: true }).first().fill("Cafe");
  await page.getByRole("button", { name: /Lưu bài học/ }).click();
  await expect(page.getByText("Bài đã lưu 1")).toBeVisible();

  // duplicate title gets suffix
  await createLesson(page, "Cafe", "One. | Một.");
  await page.getByRole("button", { name: /Lưu bài học/ }).click();
  await expect(page.getByLabel("Tên bài", { exact: true }).nth(2)).toHaveValue("Cafe (2)");

  // persists across reload
  await page.reload();
  await expect(page.getByText("Bài đã lưu 2")).toBeVisible();

  // reorder + mark difficult
  await page.getByLabel("Chuyển xuống").first().click();
  await expect(page.getByLabel("Sửa câu Anh 1").first()).toHaveValue("Hello there.");
  await page.getByLabel("Đánh dấu câu khó").first().click();
  await expect(page.getByText("Câu khó 1")).toBeVisible();

  // remove + undo
  await page.getByLabel("Xóa câu").first().click();
  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(page.getByLabel("Sửa câu Anh 1").first()).toHaveValue("Hello there.");

  // whole-lesson playback order: vi, then en twice
  const first = page.getByTestId("lesson-Cafe");
  await first.getByRole("button", { name: /Phát cả bài/ }).click();
  await expect(first.getByText("đã hoàn thành")).toBeVisible({ timeout: 15_000 });
  const log = await spoken(page);
  expect(log.slice(0, 3)).toEqual(["vi-VN:Xin chào (sửa)", "en-US:Hello there.", "en-US:Hello there."]);
  expect(log).toHaveLength(9);

  // reopening completed lesson starts at first sentence
  await expect(first.getByRole("button", { name: /Học lại/ })).toBeVisible();

  // difficult review: each marked pair once
  await page.evaluate(() => ((window as unknown as { __spoken: string[] }).__spoken.length = 0));
  await page.getByRole("button", { name: "Phát câu khó" }).click();
  await expect.poll(async () => (await spoken(page)).length).toBe(3);

  // pause / resume replays current pair
  await page.getByLabel("Hệ số nghỉ").fill("3");
  await first.getByRole("button", { name: /Học lại/ }).click();
  await first.getByRole("button", { name: /Tạm dừng/ }).click();
  await expect(first.getByText(/đang ở câu 1/)).toBeVisible();
  await expect(first.getByText("đã hoàn thành")).toHaveCount(0);

  // export
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất bài và tiến độ" }).click(),
  ]);
  const backup = testInfo.outputPath("backup.json");
  await download.saveAs(backup);
  const data = JSON.parse(readFileSync(backup, "utf8"));
  expect(data.lessons).toHaveLength(2);

  // invalid import is all-or-nothing
  const bad = testInfo.outputPath("bad.json");
  writeFileSync(bad, JSON.stringify({ ...data, lessons: [...data.lessons, { id: "x" }] }));
  await page.getByTestId("import-file").setInputFiles(bad);
  await expect(page.getByText(/File sao lưu không hợp lệ/)).toBeVisible();
  await expect(page.getByText("Bài đã lưu 2")).toBeVisible();

  // valid import keeps colliding lessons separately
  await page.getByTestId("import-file").setInputFiles(backup);
  await expect(page.getByText("Bài đã lưu 4")).toBeVisible();
  await expect(page.getByLabel("Tên bài", { exact: true }).nth(3)).toHaveValue(/Cafe.*\(/);

  // delete whole lesson asks confirmation
  page.once("dialog", (d) => d.dismiss());
  await first.getByRole("button", { name: "Xóa bài" }).click();
  await expect(page.getByText("Bài đã lưu 4")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await first.getByRole("button", { name: "Xóa bài" }).click();
  await expect(page.getByText("Bài đã lưu 3")).toBeVisible();
});

test("shows notice when Translator API is missing and keeps manual entry", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Manual", "Good morning.");
  await page.getByRole("button", { name: "Dịch câu còn thiếu" }).click();
  await expect(page.getByText(/chưa có Translator API/)).toBeVisible();
  await page.getByLabel("Nghĩa tiếng Việt 1").fill("Chào buổi sáng.");
  await page.getByRole("button", { name: /Lưu bài học/ }).click();
  await expect(page.getByText("Bài đã lưu 1")).toBeVisible();
  await expect(page.getByTestId("limits-note")).toBeVisible();
});

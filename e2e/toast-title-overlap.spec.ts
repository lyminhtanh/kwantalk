import { expect, test } from "@playwright/test";
import { stubFailingSpeech, stubSpeech } from "./fixtures/speech";

// Audit C issues 1-2 (2026-12-14):
// 1) TTS-error toast must not overlay the player tour card or the Cài đặt phát
//    sheet controls — while the stage is open the notice renders in-flow at the
//    top of the stage (stage-notice), and the tour hides while settings is open.
// 2) An extremely long unspaced lesson title must clamp to 2 lines on Home
//    cards instead of bloating the card over the Trợ lý FAB.

const LONG_WORD = "supercalifragilisticexpialidocious".repeat(8);

async function seed(page: import("@playwright/test").Page, title: string) {
  await page.addInitScript((t) => {
    const lessons = [{
      id: "overlap-1",
      title: t,
      createdAt: "2026-01-01T00:00:00.000Z",
      pairs: [
        { id: "p1", english: "Hello world, this is the first sentence.", vietnamese: "Xin chào, đây là câu đầu tiên.", difficult: false },
        { id: "p2", english: "Second sentence for the pause stepper.", vietnamese: "Câu thứ hai cho nút tăng khoảng dừng.", difficult: false },
      ],
      currentIndex: 0,
      completed: false,
      sample: false,
    }];
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  }, title);
}

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const [name, vp] of [["390x844", { width: 390, height: 844 }], ["1440x900", { width: 1440, height: 900 }]] as const) {
  test(`long unspaced title clamps on Home cards, no FAB overlap (${name})`, async ({ page }) => {
    await stubSpeech(page);
    await seed(page, LONG_WORD);
    await page.setViewportSize(vp);
    await page.goto("/");
    const titles = page.locator(".lesson-card-title");
    await expect(titles.first()).toBeVisible({ timeout: 15_000 });
    for (let i = 0; i < (await titles.count()); i++) {
      const box = await titles.nth(i).boundingBox();
      expect(box, `title ${i} present`).not.toBeNull();
      expect(box!.height, `title ${i} clamped to 2 lines`).toBeLessThanOrEqual(64);
    }
    const card = page.getByTestId("recent-lesson").first();
    const cardBox = await card.boundingBox();
    expect(cardBox!.height, "recent card does not bloat vertically").toBeLessThanOrEqual(220);
    const fab = page.locator(".guide-fab");
    if (await fab.isVisible().catch(() => false)) {
      const fabBox = await fab.boundingBox();
      expect(overlaps(cardBox!, fabBox!), "Trợ lý FAB must not overlap the long-title card").toBe(false);
    }
    const shotDir = process.env.TOAST_TITLE_SHOT_DIR;
    if (shotDir) await page.screenshot({ path: `${shotDir}/long-title-${name}.png` });
  });

  test(`TTS-error notice stays clear of tour + settings sheet controls (${name})`, async ({ page }) => {
    await stubFailingSpeech(page, 1);
    await seed(page, "Bài lỗi phát âm");
    await page.setViewportSize(vp);
    await page.goto("/");
    await page.getByTestId("recent-lesson").locator("button.play-fab").click();
    const stage = page.getByRole("dialog");
    const notice = page.getByTestId("stage-notice");
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(notice).toContainText("Không phát được");
    // The notice stays a .toast element (existing toast contracts/locators),
    // but in-flow inside the stage instead of the fixed bottom overlay.
    await expect(page.locator(".toast")).toHaveCount(1);
    await expect(page.locator(".toast")).toContainText("Không phát được câu này vì giọng đọc trên máy không đọc được.");
    await expect(page.locator(".toast")).toContainText("Hãy bấm Nghe lại");

    const noticeBox = await notice.boundingBox();
    const tour = page.getByTestId("player-tour");
    if (await tour.isVisible().catch(() => false)) {
      expect(overlaps(noticeBox!, (await tour.boundingBox())!), "notice must not cover the tour card").toBe(false);
    }

    // Open Cài đặt phát: tour card hides (one overlay at a time) and the pause
    // stepper stays tappable with the notice still on screen.
    await stage.getByTestId("stage-settings").click({ timeout: 10_000 });
    await expect(page.getByTestId("stage-settings-panel")).toBeVisible({ timeout: 10_000 });
    await expect(tour).toBeHidden({ timeout: 10_000 });
    const before = await page.getByTestId("stage-pause-stepper").innerText();
    await page.getByTestId("pause-inc").click();
    await expect.poll(async () => page.getByTestId("stage-pause-stepper").innerText()).not.toBe(before);
    const shotDir = process.env.TOAST_TITLE_SHOT_DIR;
    if (shotDir) await page.screenshot({ path: `${shotDir}/toast-sheet-${name}.png` });
  });
}

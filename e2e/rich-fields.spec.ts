import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";
import { Page } from "@playwright/test";

async function seed(page: Page, rich: boolean) {
  await page.addInitScript((richFlag) => {
    const now = Date.now();
    const lesson = {
      id: "l-rich", title: "Bài giàu",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-rich", english: "I would like a cup of coffee.", vietnamese: "Tôi muốn một tách cà phê.", difficult: true,
        review: { step: 1, due: now - 60_000 }, grades: [{ id: "g1", at: new Date(now - 3_600_000).toISOString(), ok: false }],
        ...(richFlag ? { highlightWords: ["would like"], targetHighlightWords: ["một tách cà phê"], speakingNotes: { focus: "Stress WOULD", ipaHint: "/wʊd laɪk/", stressCues: ["WOULD", "LIKE"] }, imageUrl: "/icons/icon-192.png", visualRef: "cup-photo" } : {}),
      }],
      currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  }, rich);
}

test("rich fields: highlight + speaking notes render, plain text preserved", async ({ page }) => {
  await stubSpeech(page);
  await seed(page, true);
  await page.goto("/schedule");
  await page.getByTestId("schedule-review-now-hero").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-en")).toBeVisible({ timeout: 15_000 });
  const highlights = stage.getByTestId("sentence-highlight");
  await expect(highlights).toHaveCount(2);
  await expect(highlights.first()).toHaveText("would like");
  await expect(stage.getByTestId("stage-vi").getByTestId("sentence-highlight")).toHaveText("một tách cà phê");
  await expect(stage.getByTestId("stage-en")).toHaveText("I would like a cup of coffee.");
  await expect(stage.getByTestId("speaking-notes-ipa")).toHaveText("/wʊd laɪk/");
  await expect(stage.getByTestId("speaking-notes-focus")).toContainText("Stress WOULD");
  await expect(stage.getByTestId("speaking-notes-stress")).toContainText("WOULD");
  await expect(stage.getByTestId("sentence-visual-ref")).toHaveText("cup-photo");
  await expect(stage.getByTestId("sentence-visual")).toHaveAttribute("data-variant", "player");
  await expect(stage.getByTestId("sentence-visual-image")).toHaveAttribute("src", "/icons/icon-192.png");
  await expect(stage.getByTestId("sentence-visual-image")).toHaveAttribute("alt", "I would like a cup of coffee.");
});

test("image sentences have compact previews on Home and Library lesson cards", async ({ page }) => {
  await stubSpeech(page);
  await seed(page, true);
  await page.goto("/");
  const homePreview = page.getByTestId("recent-lesson").getByTestId("lesson-sentence-preview");
  await expect(homePreview).toBeVisible({ timeout: 15_000 });
  await expect(homePreview).toContainText("I would like a cup of coffee.");
  await expect(homePreview.getByTestId("sentence-visual")).toHaveAttribute("data-variant", "card");
  await expect(homePreview.getByTestId("sentence-visual-image")).toHaveAttribute("src", "/icons/icon-192.png");

  await page.goto("/my-lessons");
  const libraryPreview = page.getByTestId("lesson-Bài giàu").getByTestId("lesson-sentence-preview");
  await expect(libraryPreview).toBeVisible({ timeout: 15_000 });
  await expect(libraryPreview.getByTestId("sentence-visual-ref")).toHaveText("cup-photo");
  await expect(libraryPreview.getByTestId("sentence-visual-image")).toBeVisible();
});

test("sentence without rich fields renders unchanged, no highlight/notes", async ({ page }) => {
  await stubSpeech(page);
  await seed(page, false);
  await page.goto("/schedule");
  await page.getByTestId("schedule-review-now-hero").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-en")).toHaveText("I would like a cup of coffee.", { timeout: 15_000 });
  await expect(stage.getByTestId("sentence-highlight")).toHaveCount(0);
  await expect(stage.getByTestId("speaking-notes")).toHaveCount(0);
});

test("broken image link hides the whole sentence-visual block", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    const lesson = {
      id: "l-broken-img", title: "Bài ảnh lỗi",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-broken-img", english: "I would like a cup of coffee.", vietnamese: "Tôi muốn một tách cà phê.", difficult: true,
        review: { step: 1, due: now - 60_000 }, grades: [{ id: "g1", at: new Date(now - 3_600_000).toISOString(), ok: false }],
        imageUrl: "https://example.com/broken.jpg",
        visualRef: "cup-photo",
      }],
      currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.route("**/broken.jpg", (route) => route.abort());
  await page.goto("/schedule");
  await page.getByTestId("schedule-review-now-hero").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-en")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("sentence-visual")).not.toBeVisible();
});

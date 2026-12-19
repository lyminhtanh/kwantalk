import { expect, Page, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

// ADR 0168: the Repeat chip opens a scope popover — repeat this sentence or
// repeat the whole lesson/session list; the last scope persists (on/off never).

async function playSample(page: Page) {
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  return stage;
}

async function gradeCurrent(stage: ReturnType<Page["getByRole"]>) {
  const ok = stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true });
  await ok.click();
}

test("repeat scope: chip opens popover with two choices; sentence scope loops the current sentence (ADR 0168 D1/D5)", async ({ page }) => {
  await stubSpeech(page);
  const stage = await playSample(page);
  const chip = stage.getByTestId("stage-loop-sentence");
  await expect(chip).toHaveAttribute("aria-haspopup", "menu");
  await chip.click();
  const picker = stage.getByTestId("stage-repeat-scope-picker");
  await expect(picker).toBeVisible();
  await expect(picker).toHaveAttribute("role", "menu");
  for (const id of ["stage-repeat-scope-sentence", "stage-repeat-scope-list"]) {
    const opt = stage.getByTestId(id);
    await expect(opt).toBeVisible();
    const box = (await opt.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.width).toBeGreaterThanOrEqual(48);
  }
  await expect(stage.getByTestId("stage-repeat-scope-sentence")).toContainText("Lặp lại câu này");
  await expect(stage.getByTestId("stage-repeat-scope-list")).toContainText("Lặp cả bài");
  await expect(stage.getByTestId("stage-repeat-scope-stop")).toHaveCount(0);
  // Esc closes without applying anything (sleep-picker semantics).
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  // Choose sentence scope: chip shows the on state and the stop affordance appears.
  await chip.click();
  await stage.getByTestId("stage-repeat-scope-sentence").click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(chip).toContainText("Đang lặp");
  // Sentence scope unchanged (ADR 0054): navigating clears it.
  await stage.getByTestId("player-transport").getByTestId("stage-next").click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
  await expect(chip).toHaveAttribute("aria-pressed", "false");
});

test("repeat scope: whole-lesson wraps to the first sentence after the last; stop turns it off (ADR 0168 D2)", async ({ page }) => {
  test.setTimeout(180_000);
  await stubSpeech(page);
  const stage = await playSample(page);
  await stage.getByTestId("stage-loop-sentence").click();
  await stage.getByTestId("stage-repeat-scope-list").click();
  await expect(stage.getByTestId("stage-loop-sentence")).toContainText("Đang lặp cả bài");
  // Persisted last scope only — the loop on/off itself is never persisted.
  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem("kwankii.settings.v1");
    return raw ? (JSON.parse(raw) as { loopScope?: string }).loopScope ?? null : null;
  }), { timeout: 15_000 }).toBe("list");
  // Grade through the pass; after câu 4/4 the loop wraps back to câu 1/4
  // instead of ending (no end screen while list scope is on).
  for (let n = 1; n <= 4; n++) {
    await expect(stage.getByRole("heading", { name: `câu ${n}/4` })).toBeVisible({ timeout: 30_000 });
    await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
    await gradeCurrent(stage);
  }
  await expect(stage.getByRole("heading", { name: "câu 1/4" })).toBeVisible({ timeout: 30_000 });
  await expect(stage.getByTestId("stage-loop-sentence")).toContainText("Đang lặp cả bài");
  // Toggle off via the menu's stop option.
  await stage.getByTestId("stage-loop-sentence").click();
  await expect(stage.getByTestId("stage-repeat-scope-stop")).toBeVisible();
  await stage.getByTestId("stage-repeat-scope-stop").click();
  await expect(stage.getByTestId("stage-loop-sentence")).toHaveAttribute("aria-pressed", "false");
});

test("repeat scope: subset (review) session labels the list option as this session (ADR 0168 D3)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    const mk = (id: string, english: string, due: number) => ({
      id, english, vietnamese: `Câu ${id}.`, difficult: false,
      review: { step: 1, due }, grades: [{ id: `g-${id}`, at: new Date(now - 3_600_000).toISOString(), ok: false }],
    });
    const lesson = {
      id: "l-repeat-scope", title: "Bài lặp phạm vi",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [mk("p1", "Due one.", now - 120_000), mk("p2", "Due two.", now - 60_000)],
      currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  await page.getByTestId("schedule-review-now-hero").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByRole("heading", { name: "câu 1/2" })).toBeVisible({ timeout: 20_000 }); // heading counter only (the status line also contains the text)
  await stage.getByTestId("stage-loop-sentence").click();
  await expect(stage.getByTestId("stage-repeat-scope-list")).toContainText("Lặp cả phiên này");
  await page.keyboard.press("Escape").catch(() => {});
});

test("repeat scope: mini-player parity — popover, list scope, persisted last scope (ADR 0168)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  // Pre-seed the persisted last scope: it must only highlight, never auto-start.
  await page.addInitScript(() => localStorage.setItem("kwankii.settings.v1", JSON.stringify({ loopScope: "list" })));
  const stage = await playSample(page);
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  const chip = mini.getByTestId("mini-loop-sentence");
  await expect(chip).toHaveAttribute("aria-pressed", "false"); // persisted scope never starts a loop
  await chip.click();
  const picker = page.getByTestId("mini-repeat-scope-picker");
  await expect(picker).toBeVisible();
  await expect(page.getByTestId("mini-repeat-scope-sentence")).toContainText("Lặp lại câu này");
  await expect(page.getByTestId("mini-repeat-scope-list")).toContainText("Lặp cả bài");
  await page.getByTestId("mini-repeat-scope-list").click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(chip).toHaveAttribute("title", /Đang lặp cả bài/); // ADR 0178: icon-only mini, state in title + aria-pressed
  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem("kwankii.settings.v1");
    return raw ? (JSON.parse(raw) as { loopScope?: string }).loopScope ?? null : null;
  }), { timeout: 15_000 }).toBe("list");
});

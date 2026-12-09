import { expect, test } from "@playwright/test";
import { endNextUtterance, stubHeldSpeech, stubSpeech } from "./fixtures/speech";

test("mini-player: prev/next, rate, pause step and sentence progress without opening the sheet", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await expect(mini.getByTestId("mini-seek")).toHaveValue("1");
  await expect(mini.getByRole("button", { name: "Câu trước" })).toBeDisabled();
  await mini.getByRole("button", { name: "Câu sau" }).click();
  await expect(mini).toContainText("2/4");
  await expect(mini.getByTestId("mini-seek")).toHaveValue("2");
  await mini.getByRole("button", { name: "Câu trước" }).click();
  await expect(mini).toContainText("1/4");
  await mini.getByRole("button", { name: "Tốc độ 1x" }).click();
  await expect(mini.getByRole("button", { name: "Tốc độ 1.25x" })).toBeVisible();
  // Default pause is the middle preset: one step down reaches the floor.
  await mini.getByRole("button", { name: "Giảm khoảng nói" }).click();
  await expect(mini.getByRole("button", { name: "Giảm khoảng nói" })).toBeDisabled();
  await mini.getByRole("button", { name: "Tăng khoảng nói" }).click();
  await expect(mini.getByRole("button", { name: "Giảm khoảng nói" })).toBeEnabled();
});

test("sentence seek: dragging the mini and stage sliders lands on that sentence (ADR 0049)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  const stageSeek = stage.getByTestId("stage-seek");
  await expect(stageSeek).toBeVisible();
  const stageBox = (await stageSeek.boundingBox())!;
  await page.mouse.move(stageBox.x + stageBox.width * 0.1, stageBox.y + stageBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(stageBox.x + stageBox.width * 0.75, stageBox.y + stageBox.height / 2);
  await expect(stage.getByTestId("stage-seek-label")).toContainText("Câu 3/4");
  await page.mouse.up();
  await expect(stage.getByRole("heading", { name: "câu 3/4" })).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  const miniSeek = mini.getByTestId("mini-seek");
  await miniSeek.focus();
  await page.keyboard.press("End");
  await expect(mini).toContainText("4/4");
  await expect(miniSeek).toHaveValue("4");
  const tabbar = page.locator(".tabbar");
  const [miniBox, tabBox] = await Promise.all([mini.boundingBox(), tabbar.boundingBox()]);
  expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(tabBox!.y + 1);
});

test("resume phase: stopping during the speaking pause persists playPhase=speak", async ({ page }) => {
  await stubHeldSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nghe…", { exact: true })).toBeVisible({ timeout: 15_000 });
  await endNextUtterance(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => page.evaluate(async () => {
    const store = await new Promise<unknown>((resolve) => {
      const req = indexedDB.open("kwankii-lessons", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => {
        const get = req.result.transaction("kv").objectStore("kv").get("store");
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => resolve(undefined);
      };
      req.onerror = () => resolve(undefined);
    });
    const raw = store !== undefined ? JSON.stringify(store) : (localStorage.getItem("pimsleur.custom-lessons.v1") ?? "");
    return raw.includes('"playPhase":"speak"');
  }), { timeout: 15_000 }).toBe(true);
});

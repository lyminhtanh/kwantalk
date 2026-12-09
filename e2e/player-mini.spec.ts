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
  await expect(mini.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
  await expect(mini.getByRole("button", { name: "Câu trước" })).toBeDisabled();
  await mini.getByRole("button", { name: "Câu sau" }).click();
  await expect(mini).toContainText("2/4");
  await expect(mini.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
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

import { expect, test } from "@playwright/test";
import { endNextUtterance, stubHeldSpeech, stubSpeech } from "./fixtures/speech";

test("mini-player: prev/next and progress only; rate/pause live in player settings", async ({ page }) => {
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
  // rate and pause chips are gone from the mini player (ADR 0049)
  await expect(mini.getByRole("button", { name: /Tốc độ/ })).toHaveCount(0);
  await expect(mini.getByRole("button", { name: /khoảng nói/ })).toHaveCount(0);
  await expect(mini.getByRole("button")).toHaveCount(4); // open, prev, next, play/pause
  for (const btn of await mini.getByRole("button").all()) {
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
  }
  // opening the player exposes them in the settings sheet
  await mini.getByRole("button", { name: /Mở trình phát/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cài đặt phát" }).click();
  await expect(dialog.getByRole("button", { name: /Tốc độ/ })).toBeVisible();
  await expect(dialog.getByText("Khoảng nói", { exact: true }).first()).toBeVisible();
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

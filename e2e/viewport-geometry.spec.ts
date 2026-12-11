import { expect, test } from "@playwright/test";

type Box = { x: number; y: number; width: number; height: number };
import { stubSpeech } from "./fixtures/speech";

// ADR 0073: geometry checks run under dedicated projects (mobile 390 /
// tablet 768x1024 / desktop 1440x900) instead of multiplying every spec.
// Width is read from the project viewport, never hardcoded per test.

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function startMini(page: import("@playwright/test").Page) {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  await expect(page.getByRole("dialog").getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await expect(page.getByTestId("mini-player")).toBeVisible();
}

test("shell has no horizontal overflow at this viewport width (ADR 0073)", async ({ page }) => {
  const width = page.viewportSize()!.width;
  await stubSpeech(page);
  for (const path of ["/", "/my-lessons", "/import", "/settings"]) {
    await page.goto(path);
    await expect(page.locator(".shell").first()).toBeVisible();
    const m = await page.evaluate(() => ({
      inner: window.innerWidth,
      scroll: document.documentElement.scrollWidth,
      bodyScroll: document.body.scrollWidth,
    }));
    expect(m.scroll, `${path} document overflow`).toBeLessThanOrEqual(width + 1);
    expect(m.bodyScroll, `${path} body overflow`).toBeLessThanOrEqual(width + 1);
    const shell = page.locator(".shell").first();
    const box = await shell.boundingBox();
    expect(box, `${path} shell box`).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    expect(m.inner).toBe(width);
  }
});

test("mini, guide FAB and tabbar do not overlap at this viewport width (ADR 0073)", async ({ page }) => {
  const width = page.viewportSize()!.width;
  await startMini(page);
  const mini = (await page.getByTestId("mini-player").boundingBox())!;
  const tabbar = (await page.locator(".tabbar").boundingBox())!;
  const fab = (await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).boundingBox())!;
  expect(mini.x).toBeGreaterThanOrEqual(0);
  expect(mini.x + mini.width).toBeLessThanOrEqual(width + 1);
  expect(overlaps(mini, tabbar)).toBe(false);
  // ADR 0113: at >=1024px the nav is a top header bar, so the mini sits
  // BELOW it (no bottom clearance); below that width it sits above the
  // bottom tabbar as before.
  if (width >= 1024) {
    expect(tabbar.y, "desktop header pinned to top").toBeLessThanOrEqual(1);
    expect(mini.y).toBeGreaterThanOrEqual(tabbar.y + tabbar.height - 1);
  } else {
    expect(mini.y + mini.height).toBeLessThanOrEqual(tabbar.y + 1);
  }
  expect(overlaps(fab, mini)).toBe(false);
  expect(overlaps(fab, tabbar)).toBe(false);
  // Only where the FAB's column intersects the mini's (narrow widths) must
  // it also sit fully above the mini; beside a centred 720px mini on a wide
  // viewport the FAB legitimately shares its vertical band.
  const xIntersects = fab.x < mini.x + mini.width && mini.x < fab.x + fab.width;
  if (xIntersects) expect(fab.y + fab.height).toBeLessThanOrEqual(mini.y + 1);
});

test("save-bar and toast clear the mini-player at this viewport width (ADR 0073)", async ({ page }) => {
  await startMini(page);
  // SPA navigation (not goto) keeps the in-memory active lesson/mini alive.
  await page.locator(".topbar").getByRole("link", { name: /Thêm bài/ }).click();
  await expect(page.getByLabel("Câu cần học")).toBeVisible();
  await page.getByLabel("Câu cần học").fill("Hello there. | Xin chào.");
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  const saveBar = page.locator(".save-bar.above-mini");
  await expect(saveBar).toBeVisible();
  await expect(page.getByTestId("mini-player")).toBeVisible();
  const mini = (await page.getByTestId("mini-player").boundingBox())!;
  const bar = (await saveBar.boundingBox())!;
  expect(overlaps(bar, mini), "save-bar overlaps mini").toBe(false);
  expect(bar.y + bar.height).toBeLessThanOrEqual(mini.y + 1);
  await saveBar.getByRole("button", { name: /Lưu thành bài học/ }).click();
  const toast = page.locator(".toast").first();
  await expect(toast).toBeVisible({ timeout: 15_000 });
  const toastBox = (await toast.boundingBox())!;
  const mini2 = (await page.getByTestId("mini-player").boundingBox())!;
  expect(overlaps(toastBox, mini2), "toast overlaps mini").toBe(false);
  expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(mini2.y + 1);
});

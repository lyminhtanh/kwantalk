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
  // sample-lesson lives on the home page (main PR #190 moved startMini here;
  // on /my-lessons the card has no such testid and the click never lands).
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  await expect(page.getByRole("dialog").getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await expect(page.getByTestId("mini-player")).toBeVisible();
}

// ADR 0125: a lesson with a very long title must not stretch the library
// grid column (and with it the layout viewport): the page stays 390 CSS px
// wide, the tabbar stays pinned to the bottom, and the guide FAB is not
// clipped by the right edge.
test("library fits viewport with a long-titled lesson; tabbar pinned (ADR 0125)", async ({ page }) => {
  const size = page.viewportSize()!;
  await stubSpeech(page);
  await page.addInitScript(() => {
    const lessons = [{
      id: "long-title-1",
      title: "Bài mẫub dj1f đj1f đj1f đj1f đj1f đj1f đj1f đj1f",
      createdAt: "2026-01-01T00:00:00.000Z",
      pairs: [{ id: "p1", english: "I would like a cup of coffee.", vietnamese: "Tôi muốn một tách cà phê.", difficult: false }],
      currentIndex: 0,
      completed: true,
      sample: true,
    }];
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  });
  await page.goto("/my-lessons");
  await expect(page.locator(".lib-card").first()).toBeVisible();
  // GuideChat lazy-loads (next/dynamic, perf gate): wait for the FAB to mount
  // before measuring, otherwise its box reads null while the chunk loads.
  await expect(page.locator(".guide-fab")).toBeVisible();
  const m = await page.evaluate(() => ({
    inner: window.innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(m.inner, "layout viewport width").toBe(size.width);
  expect(m.scroll, "document overflow").toBeLessThanOrEqual(size.width + 1);
  const boxes = await page.evaluate(() => {
    const rect = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return {
      card: rect(".lib-card"),
      tabbar: rect(".tabbar"),
      fab: rect('[data-testid="guide-fab"], .guide-fab'),
    };
  });
  expect(boxes.card, "card box").not.toBeNull();
  expect(boxes.card!.x + boxes.card!.width, "card right edge").toBeLessThanOrEqual(size.width - 8);
  if (size.width < 1024) {
    expect(boxes.tabbar, "tabbar box").not.toBeNull();
    expect(boxes.tabbar!.y + boxes.tabbar!.height, "tabbar bottom pinned").toBeGreaterThanOrEqual(size.height - 1);
    expect(boxes.tabbar!.x + boxes.tabbar!.width, "tabbar right edge").toBeLessThanOrEqual(size.width + 1);
  }
  expect(boxes.fab, "guide FAB box").not.toBeNull();
  expect(boxes.fab!.x + boxes.fab!.width, "guide FAB right edge").toBeLessThanOrEqual(size.width + 1);
});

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
  await page.getByTestId("import-parse-btn").click();
  const saveBar = page.locator(".save-bar.above-mini");
  await expect(saveBar).toBeVisible();
  await expect(page.getByTestId("mini-player")).toBeVisible();
  const mini = (await page.getByTestId("mini-player").boundingBox())!;
  const bar = (await saveBar.boundingBox())!;
  expect(overlaps(bar, mini), "save-bar overlaps mini").toBe(false);
  expect(bar.y + bar.height).toBeLessThanOrEqual(mini.y + 1);
  await saveBar.getByRole("button", { name: /Lưu thành bài học/ }).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  const toast = page.locator(".toast").first();
  await expect(toast).toBeVisible({ timeout: 15_000 });
  const toastBox = (await toast.boundingBox())!;
  const mini2 = (await page.getByTestId("mini-player").boundingBox())!;
  expect(overlaps(toastBox, mini2), "toast overlaps mini").toBe(false);
  expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(mini2.y + 1);
});

// ADR 0128: at desktop widths the fixed top header must not clip page
// titles, the nav tabs must not run under the fixed topbar actions, and
// the import page's first-step button must not read as the save action.
test.describe("desktop header clearance (ADR 0128)", () => {
  test("page title clears the header and nav rects do not overlap the topbar", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1024, "desktop project only");
    await stubSpeech(page);
    await page.goto("/");
    await expect(page.locator(".page-title").first()).toBeVisible();
    const m = await page.evaluate(() => {
      const box = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      return {
        title: box(document.querySelector(".page-title")),
        header: box(document.querySelector(".tabbar")),
        topbar: box(document.querySelector(".shell .topbar")),
        tabs: Array.from(document.querySelectorAll(".tabbar .tab")).map((el) => box(el)),
      };
    });
    expect(m.title, "title present").not.toBeNull();
    expect(m.header, "header present").not.toBeNull();
    expect(m.title!.y, "title top below header bottom").toBeGreaterThanOrEqual(m.header!.y + m.header!.height - 1);
    for (const tab of m.tabs) {
      expect(tab, "tab present").not.toBeNull();
      expect(overlaps(tab!, m.topbar!), "tab overlaps topbar actions").toBe(false);
    }
  });
  test("import page step-1 button is labelled as splitting, not listening", async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1024, "desktop project only");
    await stubSpeech(page);
    await page.goto("/import");
    const btn = page.getByTestId("import-parse-btn");
    await expect(btn).toBeVisible();
    await expect(btn).not.toHaveText("Nghe thử");
    await expect(page.getByTestId("import-parse-hint")).toContainText(/Lưu bài học/);
  });
});

test("library desktop uses 2-column grid with no overflow and search clear (audit A-desktop)", async ({ page }) => {
  const size = page.viewportSize()!;
  test.skip(size.width < 1024, "desktop only");
  await stubSpeech(page);
  await page.addInitScript(() => {
    const mk = (n: number) => ({ id: `g${n}`, title: `Bài ${n}`, createdAt: `2026-01-0${n}T00:00:00.000Z`, pairs: [{ id: `p${n}`, english: "Hello.", vietnamese: "Xin chào.", difficult: false }], currentIndex: 0, completed: false, sample: false });
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [mk(1), mk(2), mk(3)] }));
  });
  await page.goto("/my-lessons");
  await expect(page.locator(".lib-card").first()).toBeVisible();
  const m = await page.evaluate(() => {
    const cards = [...document.querySelectorAll(".lib-list .lib-card")].slice(0, 2).map((e) => e.getBoundingClientRect());
    return { scroll: document.documentElement.scrollWidth, x0: cards[0]?.x, x1: cards[1]?.x, y0: cards[0]?.y, y1: cards[1]?.y };
  });
  expect(m.scroll).toBeLessThanOrEqual(size.width + 1);
  expect(m.x1).toBeGreaterThan(m.x0! + 50);
  expect(Math.abs(m.y1! - m.y0!)).toBeLessThan(2);
  await page.getByLabel("Tìm bài").fill("Bài 1");
  await expect(page.getByTestId("library-search-clear")).toBeVisible();
  await page.getByTestId("library-search-clear").click();
  await expect(page.getByLabel("Tìm bài")).toHaveValue("");
  await expect(page.locator(".lib-list").getByText("Bài 2", { exact: true }).first()).toBeVisible();
});

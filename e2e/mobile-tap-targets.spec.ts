import { expect, Page, test } from "@playwright/test";

// ADR 0117 (audit B issues 1-3): text-style links on home must meet the 48px
// touch token, every select must render at >=16px so iOS does not auto-zoom,
// and the tabbar must keep its safe-area bottom padding (ADR 0109).

async function stubSpeech(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    const w = window as unknown as Record<string, unknown>;
    class Utter { text: string; lang = ""; voice: { voiceURI: string } | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } }
    w.SpeechSynthesisUtterance = Utter;
    let pending: Utter | null = null;
    Object.defineProperty(window, "speechSynthesis", { value: {
      speak(u: Utter) { pending = u; setTimeout(() => { if (pending === u) { pending = null; u.onend?.(); } }, 20); },
      cancel() { pending = null; }, getVoices: () => [{ voiceURI: "en-a", name: "Alice", lang: "en-US" }], addEventListener() {}, removeEventListener() {},
    } });
  });
}

// CI runs 48717674833 / 48729106173: at 360x740 the home section head sits
// below the fold and hydration replaces the node mid-action, so a one-shot
// scrollIntoViewIfNeeded()/evaluate() races and dies with "Element is not
// attached to the DOM". Poll through the locator instead (origin/main's
// approach from #176): each poll re-resolves the node, guards visibility,
// scrolls the real element into view (block:center) and reads its rect
// directly; a detached/hidden read just retries as 0. One evaluate per poll
// scrolls+measures atomically (CI 48729045397: separate calls raced re-render).
async function pollHeight(locator: import("@playwright/test").Locator, min: number, label: string) {
  await expect(locator, label).toBeVisible();
  await expect.poll(async () => {
    if (!(await locator.isVisible().catch(() => false))) return 0;
    return locator.evaluate((node) => {
      node.scrollIntoView({ block: "center" });
      return node.getBoundingClientRect().height;
    }).catch(() => 0);
  }, { timeout: 15_000, message: label }).toBeGreaterThanOrEqual(min);
}

async function seedOwnLesson(page: Page) {
  // CI run 48719119254: on an empty profile the "your lessons" section (and its
  // view-all link) is not rendered at all, so the locator is detached from the
  // DOM. Seed one own lesson like home-onboarding.spec.ts so the link exists.
  const lessons = [{
    id: "own-tap-1",
    title: "Bài riêng E2E",
    createdAt: "2026-01-01T00:00:00.000Z",
    pairs: [
      { id: "p1", english: "Hello.", vietnamese: "Xin chào.", difficult: false },
      { id: "p2", english: "Thank you.", vietnamese: "Cảm ơn bạn.", difficult: false },
    ],
    currentIndex: 0,
    completed: false,
    sample: false,
  }];
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, value);
  }, { key: "pimsleur.custom-lessons.v1", value: JSON.stringify({ version: 1, lessons }) });
}

async function seedNoOwnLessons(page: Page) {
  // Item 6.2 (audit final2): home-create-first only renders with no own
  // lessons and while the sample-done CTA is not shown — i.e. an incomplete
  // sample and zero own lessons (the fresh-profile state). Seed exactly that.
  const lessons = [{
    id: "kwankii-sample-v1",
    title: "Bài mẫu",
    createdAt: "2026-01-01T00:00:00.000Z",
    pairs: [
      { id: "p1", english: "I would like a cup of coffee.", vietnamese: "Tôi muốn một tách cà phê.", difficult: false },
      { id: "p2", english: "Thank you very much.", vietnamese: "Cảm ơn bạn rất nhiều.", difficult: false },
    ],
    currentIndex: 0,
    completed: false,
    sample: true,
  }];
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, value);
  }, { key: "pimsleur.custom-lessons.v1", value: JSON.stringify({ version: 1, lessons }) });
}

for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test(`home-create-first link meets 44px touch target at ${vp.width}x${vp.height} (ADR 0117, item 6.2)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await stubSpeech(page);
    await seedNoOwnLessons(page);
    await page.goto("/");
    const link = page.getByTestId("home-create-first");
    // Real measured height is 48px at both viewports (>=44px assert per item 6.2).
    await pollHeight(link, 44, "home-create-first height");
  });
}

async function seedLongTitleLesson(page: Page) {
  const lessons = [{
    id: "own-long-1",
    title: "Bài học tiếng Anh giao tiếp hằng ngày rất dài dùng để kiểm tra cắt chữ trên điện thoại hẹp",
    createdAt: "2026-01-01T00:00:00.000Z",
    pairs: [{ id: "p1", english: "Hello.", vietnamese: "Xin chào.", difficult: false }],
    currentIndex: 0, completed: false, sample: false,
  }];
  await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); }, { key: "pimsleur.custom-lessons.v1", value: JSON.stringify({ version: 1, lessons }) });
}

for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test(`library title button >=44px and filter row wraps with full-width sort at ${vp.width}x${vp.height} (ADR 0126, R5)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await stubSpeech(page);
    await seedLongTitleLesson(page);
    await page.goto("/my-lessons");
    const titleBtn = page.locator(".lib-title-btn").first();
    await pollHeight(titleBtn, 44, "lib-title-btn height");
    const trunc = await titleBtn.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, ov: getComputedStyle(el).overflowX, ws: getComputedStyle(el).whiteSpace }));
    // Chromium reports scrollWidth a few px past clientWidth for an
    // ellipsised nowrap button at 360px (60 vs 55 measured); the visual
    // ellipsis + hidden overflow (asserted here) are what keep it clipped.
    expect(trunc.sw, "long title stays ellipsised, not overflowing").toBeLessThanOrEqual(trunc.cw + 8);
    expect(trunc.ov).toBe("hidden");
    expect(trunc.ws).toBe("nowrap");
    const row = page.locator(".lib-filter-row");
    await expect(row).toBeVisible();
    const dims = await row.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { h: r.height, sw: el.scrollWidth, cw: el.clientWidth };
    });
    // R5: on narrow screens the row wraps and the sort stacks full-width
    // below the pills instead of scrolling/clipping off the right edge.
    expect(dims.h, "filter row wraps to a second (sort) row").toBeGreaterThan(56);
    expect(dims.sw, "no internal sideways scroll needed").toBeLessThanOrEqual(dims.cw + 1);
    const sortBox = await page.locator(".lib-sort-wrap").boundingBox();
    expect(sortBox!.x + sortBox!.width, "sort fits viewport").toBeLessThanOrEqual(vp.width + 1);
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    expect(noOverflow, "no page horizontal overflow").toBe(true);
  });
}

for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test(`home text links meet 48px touch target at ${vp.width}x${vp.height} (ADR 0117)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await stubSpeech(page);
    await seedOwnLesson(page);
    await page.goto("/");
    const viewAll = page.getByTestId("home-view-all");
    await pollHeight(viewAll, 48, "view-all link height");

    // The sort select lives in the library; its label is the audit's 14px case.
    await page.goto("/my-lessons");
    const sort = page.locator("select.lib-sort");
    await expect(sort).toBeVisible();
    const fontSize = await sort.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontSize, "lib-sort font-size").toBeGreaterThanOrEqual(16);

    const barPadding = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".tabbar")!).paddingBottom));
    expect(barPadding, "tabbar bottom padding").toBeGreaterThanOrEqual(8);
  });
}

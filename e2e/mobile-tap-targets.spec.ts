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

for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test(`home text links meet 48px touch target at ${vp.width}x${vp.height} (ADR 0117)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await stubSpeech(page);
    await seedOwnLesson(page);
    await page.goto("/");
    const viewAll = page.getByTestId("home-view-all");
    await expect(viewAll).toBeVisible();
    // CI run 48717674833: boundingBox() returned null (height read as 0) at
    // 360x740 when the section head sat below the fold before layout settled.
    // Bring the real link into view and measure its rect directly instead.
    // The home page re-renders shortly after first paint (hydration/seed load),
    // detaching the node a held locator resolved to — re-query on each poll
    // instead of scrollIntoViewIfNeeded on a stale handle (observed on main too).
    // CI run 48729045397: separate scroll then evaluate raced a re-render —
    // "Element is not attached to the DOM". One evaluate call per poll
    // scrolls and measures atomically.
    let height = 0;
    await expect.poll(async () => {
      const el = page.getByTestId("home-view-all");
      if (!(await el.isVisible().catch(() => false))) return 0;
      height = await el.evaluate((node) => {
        node.scrollIntoView({ block: "center" });
        return node.getBoundingClientRect().height;
      }).catch(() => 0);
      return height;
    }, { timeout: 15000 }).toBeGreaterThanOrEqual(48);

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

import { expect, Page, test } from "@playwright/test";

// ADR 0109 (audit B Cao/TB): selected-tab icon must not overlap its label,
// every tab link must meet the 48px project touch token (--kt-touch-min),
// and the tabbar must keep env(safe-area-inset-bottom) inside its padding.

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

for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test(`tabbar icons/targets clean at ${vp.width}x${vp.height} (ADR 0109)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await stubSpeech(page);
    await page.addInitScript(() => localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true })));
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
    await expect(nav).toBeVisible();
    const links = nav.getByRole("link");
    await expect(links).toHaveCount(4);

    const data = await page.evaluate(() => {
      const bar = document.querySelector(".tabbar")!;
      const tabs = [...bar.querySelectorAll(".tab")].map((tab) => {
        const icon = tab.querySelector(".tab-icon svg")?.getBoundingClientRect();
        const iconBox = tab.querySelector(".tab-icon")?.getBoundingClientRect();
        const label = tab.querySelector(".tab-label")?.getBoundingClientRect() ?? tab.querySelectorAll("span")[1]?.getBoundingClientRect();
        const box = tab.getBoundingClientRect();
        return {
          href: tab.getAttribute("href"), current: tab.getAttribute("aria-current"),
          w: box.width, h: box.height,
          iconW: icon?.width ?? 0, iconH: icon?.height ?? 0,
          iconBoxBottom: iconBox?.bottom ?? 0, iconBottom: icon?.bottom ?? 0,
          labelTop: label?.top ?? 0, labelBottom: label?.bottom ?? 0,
        };
      });
      return { paddingBottom: parseFloat(getComputedStyle(bar).paddingBottom), tabs };
    });

    // Safe-area: emulator inset is 0, so bottom padding must still be >= 8px
    // (the calc(8px + env(safe-area-inset-bottom)) term) and never collapse.
    expect(data.paddingBottom).toBeGreaterThanOrEqual(8);
    expect(data.tabs).toHaveLength(4);
    for (const t of data.tabs) {
      expect(t.w, `${t.href} width`).toBeGreaterThanOrEqual(48);
      expect(t.h, `${t.href} height`).toBeGreaterThanOrEqual(48);
      expect(Math.abs(t.iconW - 20), `${t.href} icon width`).toBeLessThanOrEqual(1);
      expect(Math.abs(t.iconH - 20), `${t.href} icon height`).toBeLessThanOrEqual(1);
      // Icon (and its fixed box) must clear the label: no overlap.
      expect(t.iconBottom, `${t.href} icon/label overlap`).toBeLessThanOrEqual(t.labelTop + 1);
      expect(t.iconBoxBottom, `${t.href} icon-box/label overlap`).toBeLessThanOrEqual(t.labelTop + 1);
      expect(t.labelBottom).toBeGreaterThan(t.labelTop);
    }
    const current = data.tabs.filter((t) => t.current === "page");
    expect(current).toHaveLength(1);
    expect(current[0].href).toBe("/");
    // Selected tab specifically: icon bottom clears label top with a real gap.
    expect(current[0].labelTop - current[0].iconBottom).toBeGreaterThanOrEqual(2);
  });
}

// ADR 0120: Android gesture-bar devices reporting env(safe-area-inset-bottom)=0
// must still keep the tab labels clear of the bottom edge, the nav rect must
// sit flush with the viewport bottom, the guide FAB must clear the nav by the
// gap token, and the last shell content must scroll clear of the FAB.
for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test(`nav flush, labels clear, FAB+last-content clear at ${vp.width}x${vp.height} (ADR 0120)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.emulateMedia({ colorScheme: "dark" });
    await stubSpeech(page);
    await page.addInitScript(() => localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true })));
    await page.goto("/my-lessons");
    const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
    await expect(nav).toBeVisible();

    const geo = await page.evaluate(() => {
      const bar = document.querySelector(".tabbar")!;
      const barRect = bar.getBoundingClientRect();
      const labels = [...bar.querySelectorAll(".tab-label")].map((el) => el.getBoundingClientRect());
      const fab = document.querySelector(".guide-fab")?.getBoundingClientRect();
      return {
        innerHeight: window.innerHeight,
        navBottom: barRect.bottom,
        navHeight: barRect.height,
        paddingBottom: parseFloat(getComputedStyle(bar).paddingBottom),
        minLabelBottom: Math.max(...labels.map((r) => r.bottom)),
        fabBottom: fab?.bottom ?? -1,
        fabTop: fab?.top ?? -1,
      };
    });
    // Nav fully inside the viewport: rect bottom flush with viewport bottom.
    expect(Math.abs(geo.navBottom - geo.innerHeight), "nav bottom not flush with viewport").toBeLessThanOrEqual(1);
    // Gesture-bar floor: at inset 0 the bottom padding is the 16px token.
    expect(geo.paddingBottom, "nav bottom padding below token floor").toBeGreaterThanOrEqual(16);
    expect(geo.innerHeight - geo.minLabelBottom, "tab label clipped by gesture bar").toBeGreaterThanOrEqual(15);
    // FAB sits clear of the nav (gap token 16px minus the tab row's own
    // content overflow above its 48px min-height): assert a real clearance.
    const fab = page.getByRole("button", { name: "Mở trợ lý hướng dẫn" });
    await expect(fab).toBeVisible();
    const navBox = await nav.boundingBox();
    const fabBox = await fab.boundingBox();
    const fabNavGap = navBox!.y - fabBox!.y - fabBox!.height;
    expect(fabNavGap, "FAB overlaps nav").toBeGreaterThanOrEqual(8);
    expect(fabNavGap, "FAB floats too far above nav").toBeLessThanOrEqual(24);

    // Scrolled to the very end, last shell content clears the FAB top.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
    const clear = await page.evaluate(() => {
      const shell = document.querySelector(".shell")!;
      const last = shell.lastElementChild?.getBoundingClientRect();
      const fabRect = document.querySelector(".guide-fab")!.getBoundingClientRect();
      return { lastBottom: last?.bottom ?? -1, fabTop: fabRect.top };
    });
    expect(clear.lastBottom, "last content under FAB at scroll end").toBeLessThanOrEqual(clear.fabTop + 1);
  });
}

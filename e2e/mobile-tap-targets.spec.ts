import { expect, Page, test } from "@playwright/test";

// ADR 0115 (audit B issues 1-3): text-style links on home must meet the 48px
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

for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  test(`home text links meet 48px touch target at ${vp.width}x${vp.height} (ADR 0115)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await stubSpeech(page);
    await page.goto("/");
    const viewAll = page.getByTestId("home-view-all");
    await expect(viewAll).toBeVisible();
    const box = await viewAll.boundingBox();
    expect(box?.height ?? 0, "view-all link height").toBeGreaterThanOrEqual(48);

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

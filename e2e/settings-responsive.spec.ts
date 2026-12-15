import { expect, Page, test } from "@playwright/test";

async function stubSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    class Utter {
      text: string; lang = ""; voice: { voiceURI: string } | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    w.SpeechSynthesisUtterance = Utter;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) { setTimeout(() => u.onend?.(), 20); },
        cancel() {},
        getVoices: () => [
          { voiceURI: "en-a", name: "Alice", lang: "en-US" },
          { voiceURI: "vi-a", name: "Linh", lang: "vi-VN" },
        ],
        addEventListener() {},
        removeEventListener() {},
      },
    });
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: true, url: "https://worker.test", key: "test-key", storeClips: true }));
    localStorage.setItem("kwankii.sync.v1", JSON.stringify({ backend: "off", audioEnabled: false }));
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
  test(`settings rows fit at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await stubSpeech(page);
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");

    const searchBox = await page.getByTestId("settings-search").evaluate((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { height: r.height, fontSize: parseFloat(cs.fontSize) };
    });
    expect(searchBox.height, "settings search is at least 48px tall").toBeGreaterThanOrEqual(48);
    expect(searchBox.fontSize, "settings search text is 16px").toBeGreaterThanOrEqual(16);

    const themeGroup = page.getByRole("radiogroup", { name: "Chế độ giao diện" });
    await expect(themeGroup).toBeVisible();
    const chips = themeGroup.getByRole("radio");
    await expect(chips).toHaveCount(4);

    const groupBox = await themeGroup.boundingBox();
    expect(groupBox).not.toBeNull();
    const chipBoxes = await chips.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { text: el.textContent?.trim(), x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
    }));
    // Audit B #3: at ≤480px the 4-option segmented control wraps to two rows
    // so no segment is squeezed below the touch floor; each chip stays visible,
    // fully inside the group/viewport, with its label on one line.
    const chipRows = [...new Set(chipBoxes.map((chip) => Math.round(chip.y)))];
    expect(chipRows.length, "theme segmented wraps to at most two rows").toBeLessThanOrEqual(2);
    for (const chip of chipBoxes) {
      expect(chip.text, chip.text).toBeTruthy();
      expect(chip.x, `${chip.text} left inside group`).toBeGreaterThanOrEqual(groupBox!.x - 1);
      expect(chip.right, `${chip.text} right inside group`).toBeLessThanOrEqual(groupBox!.x + groupBox!.width + 1);
      expect(chip.right, `${chip.text} right inside viewport`).toBeLessThanOrEqual(viewport.width + 1);
      expect(chip.scrollWidth, `${chip.text} label fits on one line`).toBeLessThanOrEqual(chip.clientWidth);
      expect(chip.height, `${chip.text} meets the 44px touch floor`).toBeGreaterThanOrEqual(44);
      expect(chip.height, `${chip.text} single line height`).toBeLessThan(56);
      expect(chip.width, `${chip.text} meets the 44px touch floor width`).toBeGreaterThanOrEqual(44);
    }

    const qr = await page.getByRole("button", { name: "Chuyển sang điện thoại bằng mã QR" }).evaluate((btn) => {
      const row = btn.closest(".setting-row")!;
      const label = row.querySelector(".label-group")!;
      const rowRect = row.getBoundingClientRect();
      const labelRect = label.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      return {
        rowWidth: rowRect.width,
        rowHeight: rowRect.height,
        labelWidth: labelRect.width,
        labelRatio: labelRect.width / rowRect.width,
        labelBottom: labelRect.bottom,
        buttonTop: btnRect.top,
        buttonWidth: btnRect.width,
      };
    });
    expect(qr.labelRatio, "QR text column keeps a readable width").toBeGreaterThanOrEqual(0.55);
    expect(qr.buttonTop, "QR button drops below the text").toBeGreaterThanOrEqual(qr.labelBottom - 2);
    expect(qr.rowHeight, "QR row is not a tall narrow column").toBeLessThan(260);

    for (const id of ["voice-en", "voice-vi"]) {
      const fit = await page.locator(`#${id}`).evaluate((sel) => {
        const cs = getComputedStyle(sel);
        const cv = document.createElement("canvas").getContext("2d")!;
        cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const text = (sel as HTMLSelectElement).options[(sel as HTMLSelectElement).selectedIndex]?.text ?? "";
        const rowRect = sel.closest(".setting-row")!.getBoundingClientRect();
        const padding = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        return {
          textWidth: cv.measureText(text).width,
          available: sel.clientWidth - padding - 24,
          selectWidth: sel.getBoundingClientRect().width,
          rowWidth: rowRect.width,
        };
      });
      expect(fit.textWidth, `${id} selected voice label is not cut`).toBeLessThanOrEqual(fit.available);
      expect(fit.selectWidth / fit.rowWidth, `${id} select spans its row line`).toBeGreaterThanOrEqual(0.9);
    }
  });
}

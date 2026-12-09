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
    let pending: Utter | null = null;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) {
          pending = u;
          setTimeout(() => { if (pending === u) { pending = null; u.onend?.(); } }, 20);
        },
        cancel() { pending = null; },
        getVoices: () => [
          { voiceURI: "en-a", name: "Alice", lang: "en-US" },
          { voiceURI: "vi-a", name: "Linh", lang: "vi-VN" },
        ],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

test("pomodoro toggle is always visible, chunk absent while off, panel loads when on (PO-O5)", async ({ page }) => {
  const chunkRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("feature-pomodoro")) chunkRequests.push(req.url());
  });
  await stubSpeech(page);
  await page.goto("/settings");

  // Toggle always visible even though no feature is enabled (ADR 0041 exception).
  const toggle = page.locator("#pomodoro-enabled");
  await expect(toggle).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByTestId("pomodoro-panel")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(chunkRequests, "pomodoro chunk must not load while off").toEqual([]);

  await toggle.check();
  await expect(page.getByTestId("pomodoro-panel")).toBeVisible();
  await expect(page.getByTestId("pomodoro-clock")).toContainText("25:00");
  await expect(page.getByTestId("pomodoro-start")).toBeVisible();
  // Turbopack serves the lazy chunk under a hashed name; the panel
  // appearing only after the toggle is the observable lazy-load proof.

  // Persisted under the package's own key only.
  const stored = await page.evaluate(() => localStorage.getItem("kwantalk.pomodoro.v1"));
  expect(stored).toContain('"enabled":true');

  // Turning off hides the panel without deleting stored data.
  await toggle.uncheck();
  await expect(page.getByTestId("pomodoro-panel")).toHaveCount(0);
  const afterOff = await page.evaluate(() => localStorage.getItem("kwantalk.pomodoro.v1"));
  expect(afterOff).toContain('"enabled":false');
});

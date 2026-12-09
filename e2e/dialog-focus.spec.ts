import { expect, Page, test } from "@playwright/test";

/** Dialog keyboard behaviour (ADR 0043): focus trap, Escape, focus return; roving radiogroup. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
  });
});

async function openPwaModal(page: Page) {
  await page.goto("/settings");
  const opener = page.getByRole("button", { name: /hướng dẫn|how to/i }).first();
  await opener.focus();
  await opener.click();
  const modal = page.getByTestId("pwa-modal").locator('[role="dialog"]');
  await expect(modal).toBeVisible();
  return { opener, modal };
}

test("PWA modal auto-focuses, traps Tab, closes on Escape and returns focus", async ({ page }) => {
  const { opener, modal } = await openPwaModal(page);
  const close = modal.getByRole("button");
  await expect(close).toBeFocused();
  // Tab wraps: the modal has one focusable element, so focus must stay on it.
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pwa-modal")).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("theme radiogroup: one tab stop, arrows move focus and selection", async ({ page }) => {
  await page.goto("/settings");
  const group = page.locator('[role="radiogroup"][aria-label]');
  const theme = page.locator('[role="radiogroup"]', { has: page.locator('[role="radio"][aria-checked="true"]') }).first();
  const checked = theme.locator('[role="radio"][aria-checked="true"]');
  await expect.poll(() => checked.evaluate((el) => (el as HTMLElement).tabIndex)).toBe(0);
  const others = theme.locator('[role="radio"]:not([aria-checked="true"])');
  for (let i = 0; i < (await others.count()); i++) {
    await expect.poll(() => others.nth(i).evaluate((el) => (el as HTMLElement).tabIndex)).toBe(-1);
  }
  const beforeText = await checked.textContent();
  await checked.focus();
  await checked.press("ArrowRight");
  await expect(theme.locator('[role="radio"][aria-checked="true"]')).not.toHaveText(beforeText ?? "");
  await expect(page.locator(':focus')).toHaveAttribute("role", "radio");
  await expect(page.locator(':focus')).toHaveAttribute("aria-checked", "true");
  expect(group).toBeTruthy();
});

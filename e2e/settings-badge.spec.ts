import { expect, test } from "@playwright/test";

// R6: the keep-awake switch badge must mirror the switch state (same value the
// knob renders from) after a single manual-style toggle, both ways.
test("keep-awake badge flips with the switch both ways", async ({ page }) => {
  await page.goto("/settings");
  const sw = page.locator("#keep-awake");
  const row = page.locator(".setting-row", { has: sw });
  const badge = row.locator(".switch-state");
  test.skip(await sw.isDisabled(), "wakeLock unsupported in this browser: switch is disabled and cannot toggle");

  const wasChecked = await sw.isChecked();
  await expect(badge).toContainText(wasChecked ? "Đang bật" : "Đang tắt");

  await sw.click();
  await expect(sw).toBeChecked({ checked: !wasChecked });
  await expect(badge).toContainText(!wasChecked ? "Đang bật" : "Đang tắt");

  await sw.click();
  await expect(sw).toBeChecked({ checked: wasChecked });
  await expect(badge).toContainText(wasChecked ? "Đang bật" : "Đang tắt");
});

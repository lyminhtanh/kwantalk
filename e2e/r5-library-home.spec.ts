import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

// R5 library/home audit: sort wraps full-width on mobile (not clipped),
// home sample entry never overlaps the primary CTA, tile height natural.
test("R5: mobile sort in viewport, home CTAs do not overlap, tile not stretched", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("sample-lesson")).toBeVisible();
  const boxes = await page.evaluate(() => {
    const r = (s: string) => { const e = document.querySelector(s); const b = e?.getBoundingClientRect(); return b ? { x: b.x, y: b.y, width: b.width, height: b.height, right: b.right } : null; };
    return { cta: r(".home-start-here"), fab: r('[data-testid="sample-lesson"] button') };
  });
  expect(boxes.cta, "primary CTA").not.toBeNull();
  expect(boxes.fab, "sample play").not.toBeNull();
  expect(boxes.fab!.y, "sample play below CTA").toBeGreaterThanOrEqual(boxes.cta!.y + boxes.cta!.height - 1);
  expect(boxes.fab!.right).toBeLessThanOrEqual(391);

  await page.goto("/my-lessons");
  const sort = page.locator(".lib-sort-wrap");
  await expect(sort).toBeVisible();
  const sb = (await sort.boundingBox())!;
  expect(sb.x + sb.width).toBeLessThanOrEqual(391);
  expect(sb.width).toBeGreaterThan(300);
  const selBox = await page.locator("select.lib-sort").boundingBox();
  const selStyle = await page.locator("select.lib-sort").evaluate((el) => { const c = getComputedStyle(el); return { h: c.height, minH: c.minHeight, token: c.getPropertyValue("--kt-touch-min") }; });
  expect(parseFloat(selStyle.h), "sort select tap target " + JSON.stringify(selStyle)).toBeGreaterThanOrEqual(44);
  const optTexts = await page.locator("select.lib-sort option").allTextContents();
  expect(optTexts).toContain("Theo thứ tự đã lưu");
  expect(optTexts).toContain("Bài mới thêm lên đầu");
  expect(optTexts).toContain("Bài cũ thêm lên đầu");
  const tile = page.locator(".lib-tile").first();
  if (await tile.count()) {
    const tb = (await tile.boundingBox())!;
    const card = (await page.locator(".lib-card").first().boundingBox())!;
    expect(tb.height).toBeLessThan(card.height - 8);
  }
});

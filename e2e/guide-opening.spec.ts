import { expect, test } from "@playwright/test";
import GUIDE_PAGES from "../src/lib/guide/pages.json";

test("guide opening at 390px shows 2 samples (ADR 0152 dedupe) + at most 4 primary chips; the rest hide behind Việc khác and Xem thêm", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();

  // ADR 0152: "Cài giọng đám mây miễn phí" sample chip removed as duplicate of the action chip.
  for (const question of ["Làm sao chuyển bài sang máy khác?", "Ôn câu khó là gì?"]) {
    await expect(panel.getByRole("button", { name: question, exact: true })).toBeVisible();
  }

  // Primary chips: Đồng bộ Drive shows on this e2e build (GOOGLE_CLIENT_ID set by the webServer).
  // Tìm bài cộng đồng is hidden until a Directory address is configured (C-behavior V1: never advertise a dead feature).
  await expect(panel.getByRole("button", { name: "Tìm bài cộng đồng", exact: true })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Đồng bộ Drive", exact: true })).toBeVisible();
  expect(await panel.locator(".chip.action:visible").count()).toBeLessThanOrEqual(4);

  // Secondary actions are hidden until Việc khác.
  await expect(panel.getByRole("button", { name: "Ngăn bài theo ngôn ngữ", exact: true })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Lịch ôn", exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Việc khác", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Ngăn bài theo ngôn ngữ", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Lịch ôn", exact: true })).toBeVisible();

  // Topics (ADR 0152 label): first 6 only, Xem thêm reveals all. The community topic is
  // hidden until a Directory exists (r2-C V1/N3), so counts exclude that one page here.
  const visibleTopicCount = GUIDE_PAGES.length - 1;
  await expect(panel.getByText("Chủ đề hướng dẫn — xem tất cả", { exact: true })).toBeVisible();
  await panel.getByText("Chủ đề hướng dẫn — xem tất cả", { exact: true }).click();
  const topics = panel.locator(".guide-topics .chip");
  await expect(topics).toHaveCount(6); // 5 of the first 6 pages (community hidden) + Xem thêm
  await topics.first().scrollIntoViewIfNeeded();
  await panel.getByRole("button", { name: "Xem thêm", exact: true }).click();
  await expect(topics).toHaveCount(visibleTopicCount);
});

test("mobile sheet at 360px: scrim blocks tap-through and closes, chips wrap inside the panel with no clipped label, send reads enabled only with text (ADR 0153, r3-B N1)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, 300));
  const scrollYBeforeOpen = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('.guide-fab')?.click());
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();

  // Chips wrap (r3-B N1 supersedes the ADR 0153 scrollable row): every chip stays
  // fully inside the panel horizontally at 360px, no label clipped at the edge.
  const row = panel.locator(".guide-chips").first();
  expect(await row.evaluate((el) => getComputedStyle(el).flexWrap)).toBe("wrap");
  const panelBox = await panel.boundingBox();
  const chipBoxes = await row.locator(".chip").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
  for (const chip of chipBoxes) {
    expect(chip.left).toBeGreaterThanOrEqual(panelBox!.x - 1);
    expect(chip.right).toBeLessThanOrEqual(panelBox!.x + panelBox!.width + 1);
  }

  // Send: disabled while empty, primary-token enabled once text is typed.
  const send = panel.getByRole("button", { name: "Gửi câu hỏi", exact: true });
  await expect(send).toBeDisabled();
  const disabledBg = await send.evaluate((el) => getComputedStyle(el).backgroundColor);
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("cách đồng bộ Drive");
  await expect(send).toBeEnabled();
  const enabledBg = await send.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(enabledBg).not.toBe(disabledBg);

  // Scrim tap closes the sheet (and blocks the page below while open).
  await page.getByTestId("guide-scrim").click({ position: { x: 180, y: 20 } });
  await expect(panel).toHaveCount(0);
  // Background scroll position is restored on close (body-scroll lock, ADR 0153).
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollYBeforeOpen);
});

test("mobile sheet at 360px: swiping inside the sheet scrolls only the conversation, background stays put (ADR 0153)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 500 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, 300));
  const scrollYBeforeOpen = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('.guide-fab')?.click());
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();
  // Grow the conversation past the list height so the list really can scroll.
  await panel.getByRole("button", { name: "Làm sao chuyển bài sang máy khác?", exact: true }).click(); // ADR 0152: deduped sample chip
  await expect.poll(() => panel.locator(".guide-bubble.me").count()).toBe(1);
  await page.waitForTimeout(1500);
  const list = panel.locator(".guide-list");
  expect(await list.evaluate((el) => getComputedStyle(el).overscrollBehaviorY)).toBe("contain");
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  // The conversation list is the scroll region: scrolling it works immediately.
  await list.evaluate((el) => { el.scrollTop = 200; });
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  // Pinned body: the background page cannot scroll behind the sheet.
  await page.evaluate(() => window.scrollTo(0, 999));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await panel.getByRole("button", { name: "Đóng trợ lý" }).click();
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollYBeforeOpen);
});

test("desktop empty sheet: topic row fully inside panel, send/mic visible labels match aria (r4 #8/#10)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();
  const summary = panel.getByText("Chủ đề hướng dẫn — xem tất cả", { exact: true });
  await expect(summary).toBeVisible();
  const panelBox = await panel.boundingBox();
  const summaryBox = await summary.boundingBox();
  const formBox = await panel.locator(".guide-form").boundingBox();
  expect(panelBox).toBeTruthy(); expect(summaryBox).toBeTruthy(); expect(formBox).toBeTruthy();
  // Row not half-cut: fully above the input form and inside the panel.
  expect(summaryBox!.y + summaryBox!.height).toBeLessThanOrEqual(formBox!.y + 1);
  expect(summaryBox!.y + summaryBox!.height).toBeLessThanOrEqual(panelBox!.y + panelBox!.height + 1);
  // Visible send label matches aria; mic carries a visible text label too.
  await expect(panel.getByRole("button", { name: "Gửi câu hỏi", exact: true })).toContainText("Gửi câu hỏi");
  const mic = panel.locator(".guide-mic");
  if (await mic.count()) {
    await expect(mic).toBeVisible();
    await expect(mic.locator(".guide-mic-label")).toContainText("Nói");
  }
});

test("mobile header stays one line after a question (r4 #9)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Làm sao chuyển bài sang máy khác?", exact: true }).click();
  await expect.poll(() => panel.locator(".guide-bubble.me").count()).toBe(1);
  const headBox = await panel.locator(".guide-head").boundingBox();
  const titleBox = await panel.locator(".guide-head-text strong").boundingBox();
  expect(headBox).toBeTruthy(); expect(titleBox).toBeTruthy();
  // Single-line header: title sits on the first line of the head row.
  expect(Math.abs(titleBox!.y - headBox!.y)).toBeLessThanOrEqual(20);
  const ctx = panel.getByTestId("guide-context");
  if (await ctx.count()) {
    // R9: header stays exactly one line after send — context truncates on the
    // title row (full text via title/aria-label), never wraps below it.
    await expect(ctx).toContainText("màn Học");
    await expect(ctx).toHaveAttribute("title", "Hội thoại từ màn Học");
    const ctxBox = await ctx.boundingBox();
    expect(Math.abs(ctxBox!.y - titleBox!.y)).toBeLessThanOrEqual(12);
    expect(headBox!.height!).toBeLessThanOrEqual(titleBox!.height + 34);
    expect(ctxBox!.width!).toBeGreaterThan(0);
    expect(await ctx.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe("nowrap");
    expect(await ctx.evaluate((el) => getComputedStyle(el).overflow)).toBe("hidden");
  }
});

test("r6 mobile empty sheet fits viewport: header visible, list scrolls internally", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".guide-head")).toBeVisible();
  const box = await panel.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844 + 1);
  const list = panel.locator(".guide-list");
  expect(await list.evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
});

test("R9 fades stay in edge strips: first line in fade-free zone at scroll end (mobile+desktop)", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
    const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
    await expect(panel).toBeVisible();
    const list = panel.locator(".guide-list");
    // Build a long conversation until the list actually scrolls.
    const questions = ["Làm sao chuyển bài sang máy khác?", "Ôn câu khó là gì?", "Làm sao cài giọng đám mây miễn phí?", "Cách học câu khó như thế nào?"];
    for (let i = 0; i < questions.length; i++) {
      await expect(panel.locator(".guide-thinking")).toHaveCount(0, { timeout: 15000 }).catch(() => undefined);
      const input = panel.getByLabel("Câu hỏi cho trợ lý");
      await input.fill(questions[i]);
      await panel.getByRole("button", { name: "Gửi câu hỏi" }).click();
      await expect.poll(async () => panel.locator(".guide-bubble.me").count(), { timeout: 15000 }).toBeGreaterThan(i);
      await panel.locator(".guide-list [data-guide-list-end]").waitFor().catch(() => undefined);
      if (await list.evaluate((el) => el.scrollHeight > el.clientHeight + 4)) break;
    }
    test.skip(!(await list.evaluate((el) => el.scrollHeight > el.clientHeight + 4)), `no overflow at ${width}px`);
    // Fade bands are confined to the --kt-space-2 (8px) edge strips; padding /
    // scroll-padding tokens keep text lines clear of them.
    expect(await list.evaluate((el) => getComputedStyle(el).scrollPaddingBottom)).toBe("56px");
    expect(await list.evaluate((el) => getComputedStyle(el).scrollPaddingTop)).toBe("32px");
    // Scroll to end: last content bottom sits above the bottom fade strip.
    await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(150);
    const end = await list.evaluate((el) => {
      const lb = el.getBoundingClientRect();
      let lowest = 0;
      el.querySelectorAll(":scope > *").forEach((c) => {
        const r = c.getBoundingClientRect();
        if (r.top < lb.bottom && r.bottom > lb.top) lowest = Math.max(lowest, r.bottom);
      });
      return { listBottom: lb.bottom, lowest, scrollPaddingBottom: parseFloat(getComputedStyle(el).scrollPaddingBottom) };
    });
    expect(end.lowest).toBeLessThanOrEqual(end.listBottom - 8 + 1);
    // Bring a middle bubble into view (scrollIntoView honours scroll-padding-top):
    // its top must be inside the fade-free zone (>= 8px below the list top).
    const topCheck = await list.evaluate((el) => {
      const kids = [...el.querySelectorAll(":scope > *")].filter((c) => c.getBoundingClientRect().height > 0);
      const mid = kids[Math.floor(kids.length / 2)];
      mid.scrollIntoView({ block: "start" });
      const lb = el.getBoundingClientRect();
      const r = mid.getBoundingClientRect();
      return { top: r.top - lb.top, padTop: parseFloat(getComputedStyle(el).scrollPaddingTop) };
    });
    expect(topCheck.top).toBeGreaterThanOrEqual(8);
    expect(topCheck.top).toBeGreaterThanOrEqual(topCheck.padTop - 2);
  }
});

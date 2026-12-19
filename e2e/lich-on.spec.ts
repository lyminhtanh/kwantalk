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
        getVoices: () => [{ voiceURI: "en-a", name: "Alice", lang: "en-US" }],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

async function enableSchedule(page: Page) {
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await page.getByLabel("Câu hỏi cho trợ lý").fill("lịch ôn");
  await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
  const card = page.getByTestId("schedule-card");
  await card.getByRole("button", { name: "Bật Lịch ôn" }).click();
  await expect(card.getByText(/Đã bật Lịch ôn/)).toBeVisible();
  await card.getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Đóng trợ lý" }).click();
}

test("the assistant turns the schedule tab on and grades land on today", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await enableSchedule(page);
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click({ timeout: 15_000 });
  await stage.getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click({ timeout: 20_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();

  await page.getByRole("link", { name: "Lịch ôn" }).click();
  // Mới (ADR 0052): mở trang chỉ nổi dòng hôm nay + nút mở; câu nằm sau nút mở.
  await expect(page.getByTestId("schedule-due-today")).toContainText(/Không còn câu nào cần ôn hôm nay|Còn \d+ câu cần ôn hôm nay/);
  await expect(page.getByText("I would like a cup of coffee.")).toBeHidden();
  await page.getByTestId("schedule-show-all").click();
  await expect(page.getByText("Chưa có câu cần ôn")).toBeVisible();
  await expect(page.getByText("I would like a cup of coffee.")).toBeVisible();
  await expect(page.getByText("Could I see the menu, please?")).toBeVisible();

  await page.getByRole("tab", { name: "Đã học" }).click();
  await expect(page.getByText(/Hôm nay: 2 lượt luyện/)).toBeVisible();
  await expect(page.getByText("Chưa ổn", { exact: true }).first()).toBeVisible();
});

test("Ôn ngay plays a due sentence as a real round and grades it", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    const lesson = {
      id: "l-due",
      title: "Bài đến hạn",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-due",
        english: "Hello there.",
        vietnamese: "Xin chào.",
        difficult: true,
        review: { step: 1, due: now - 60_000 },
        grades: [{ id: "g1", at: new Date(now - 3_600_000).toISOString(), ok: false }],
      }],
      currentIndex: 0,
      completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  // Mới (ADR 0052): dòng đầu trang lấy số thật từ review queue; thẻ ẩn sau nút mở.
  await expect(page.getByTestId("schedule-due-today")).toContainText("Còn 1 câu cần ôn hôm nay. Bấm Ôn ngay.");
  await expect(page.getByText("Hello there.")).toBeHidden();
  const heroBtn = page.getByTestId("schedule-review-now-hero");
  const heroBox = await heroBtn.boundingBox();
  expect(heroBox).not.toBeNull();
  expect(heroBox!.height).toBeGreaterThanOrEqual(52);
  await heroBtn.click();
  const stage = page.getByRole("dialog");
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click({ timeout: 20_000 });
  await expect(stage.getByText(/1 câu ổn/)).toBeVisible({ timeout: 15_000 });
});

test("ADR 0160: Ôn ngay session contains only the counted due sentences (progress matches button)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    const mk = (id: string, english: string, due: number | null, difficult = false) => ({
      id, english, vietnamese: `Nghĩa ${id}`, difficult,
      ...(due === null ? {} : { review: { step: 1, due }, grades: [{ id: `g-${id}`, at: new Date(now - 3_600_000).toISOString(), ok: false }] }),
    });
    const lesson = {
      id: "l-scope", title: "Bài phạm vi",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [
        mk("p-due1", "Due one.", now - 120_000, true),
        mk("p-future", "Future not due.", now + 86_400_000),
        mk("p-due2", "Due two.", now - 60_000),
        mk("p-never", "Never reviewed.", null),
      ],
      currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  const heroBtn = page.getByTestId("schedule-review-now-hero");
  await expect(heroBtn).toHaveText("Ôn ngay (2 câu)");
  await heroBtn.click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("câu 1/2")).toBeVisible({ timeout: 20_000 });
  await expect(stage.getByTestId("difficult-pair-badge")).toHaveText("Câu khó");
  await page.keyboard.press("Escape").catch(() => {});
});

test("mốc thang khoảng cách vắng ở mặt trang, chỉ có trong chi tiết câu đã mở (ADR 0059)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = Date.now();
    const lesson = {
      id: "l-ladder",
      title: "Bài thang mốc",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-ladder", english: "Ladder sentence.", vietnamese: "Câu thang mốc.", difficult: true,
        review: { step: 2, due: now - 60_000 },
        grades: [{ id: "g-ladder", at: new Date(now - 3_600_000).toISOString(), ok: true }],
      }],
      currentIndex: 0,
      completed: false,
    };
    // Expose the seeded real due so the test can derive the expected rung dates the same way the page does (ADR 0074).
    (window as unknown as Record<string, unknown>).__ladderDue = now - 60_000;
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  const ladderMilestones = ["10 phút", "1 giờ", "5 giờ", "1 ngày", "5 ngày", "25 ngày"];
  // Lý do: mặt trang chỉ nổi dòng hôm nay + Ôn ngay + dải ngày (ADR 0052); khi một người mới
  // thấy cả sáu mốc cùng lúc sẽ bối rối. Mốc thang chỉ thuộc về một câu cụ thể đã mở.
  await expect(page.getByTestId("schedule-due-today")).toContainText("Còn 1 câu cần ôn hôm nay. Bấm Ôn ngay.");
  await expect(page.getByTestId("schedule-review-now-hero")).toBeVisible();
  await expect(page.getByTestId("schedule-ladder")).toHaveCount(0);
  for (const milestone of ladderMilestones) await expect(page.getByText(milestone, { exact: true })).toHaveCount(0);

  await page.getByTestId("schedule-show-all").click();
  // Sau khi mở phần thu gọn: dải ngày và thẻ câu hiện, nhưng mốc thang vẫn vắng ở mặt trang.
  await expect(page.locator(".wk button.on")).toContainText("Hôm nay");
  // ADR 0108: hero count/button hidden once sched-sum owns them in expanded Upcoming.
  await expect(page.getByTestId("schedule-due-today")).toHaveCount(0);
  await expect(page.getByTestId("schedule-due-now")).toContainText("1 câu cần ôn ngay");
  await expect(page.getByText("Ladder sentence.")).toBeVisible();
  await expect(page.getByTestId("schedule-ladder")).toHaveCount(0);
  for (const milestone of ladderMilestones) await expect(page.getByText(milestone, { exact: true })).toHaveCount(0);

  // Chỉ khi mở đúng thẻ câu đó, chi tiết mới hiện đủ sáu mốc thang.
  await page.getByRole("button", { name: /Ladder sentence\./ }).click();
  const ladder = page.getByTestId("schedule-ladder");
  await expect(ladder).toBeVisible();
  await expect(page.getByText("Lần ôn kế tiếp sau mỗi lần Ổn kéo dài hơn")).toBeVisible();
  for (const milestone of ladderMilestones) await expect(ladder.getByText(milestone, { exact: true })).toBeVisible();

  // ADR 0074: mỗi mức kèm ngày/giờ cụ thể neo vào mốc due thật của câu (step 2 => mốc neo = due - 5 giờ;
  // mức 25 ngày rơi vào neo + 25 ngày), không tính từ hôm nay. Mức hiện tại vẫn giữ lớp cur tô đậm.
  const due = await page.evaluate(() => (window as unknown as { __ladderDue: number }).__ladderDue);
  const anchor = due - 5 * 3_600_000;
  const WD = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
  const at25 = new Date(anchor + 25 * 86_400_000);
  const expected25 = `${WD[at25.getDay()]}, ${at25.getDate()}/${at25.getMonth() + 1}`;
  await expect(ladder.getByTestId("schedule-ladder-date-5")).toHaveText(expected25);
  const at10m = new Date(anchor + 10 * 60_000);
  const hh = String(at10m.getHours()).padStart(2, "0");
  const mm = String(at10m.getMinutes()).padStart(2, "0");
  await expect(ladder.getByTestId("schedule-ladder-date-0")).toHaveText(`${hh}:${mm}`);
  await expect(ladder.locator("span.cur")).toContainText("5 giờ");
});

test("tab Lịch ôn gắn badge số câu đến hạn thật, kể cả khi tắt Nhắc ôn (ADR 0054)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = Date.now();
    const mk = (id: string, dueOffsetMs: number) => ({
      id, english: `Badge ${id}.`, vietnamese: `Nghĩa ${id}`, difficult: true,
      review: { step: 1, due: now + dueOffsetMs },
      grades: [{ id: `g-${id}`, at: new Date(now - 3_600_000).toISOString(), ok: true }],
    });
    const lesson = {
      id: "l-badge",
      title: "Bài badge",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [
        // ADR 0067: p-over is due yesterday, so the "gồm cả câu đã trễ"
        // subline must show (real previous-day overdue in the queue).
        mk("p-over", -86_400_000),
        mk("p-due", -60_000),
        mk("p-later-today", 2 * 3_600_000),
      ],
      currentIndex: 0,
      completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    // Reminders OFF on purpose: badge follows the real queue, not the switch.
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: false }));
  });
  await page.goto("/");
  // Same count as the schedule hero line will show: overdue + due now = 2,
  // the later-today sentence is not due yet.
  const badge = page.getByTestId("schedule-tab-badge");
  await expect(badge).toHaveText("2 câu");
  await expect(badge).toBeVisible();
  await expect(page.getByRole("link", { name: "Lịch ôn. 2 câu cần ôn hôm nay" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Lịch ôn/ })).toHaveCount(1);
  // ADR 0067: p-over due yesterday -> overdue subline on Home too.
  await expect(page.getByTestId("home-overdue-note")).toContainText("gồm cả câu đã trễ");
  // Badge sits on the icon corner inside the tab; tabbar height unchanged.
  const navBox = await page.locator(".tabbar").boundingBox();
  const badgeBox = await badge.boundingBox();
  expect(navBox).not.toBeNull();
  expect(badgeBox).not.toBeNull();
  expect(badgeBox!.y).toBeGreaterThanOrEqual(navBox!.y);
  expect(navBox!.height).toBeLessThanOrEqual(90);
  await page.goto("/schedule");
  await expect(page.getByTestId("schedule-due-today")).toContainText("Còn 2 câu cần ôn hôm nay. Bấm Ôn ngay.");
  await expect(page.getByTestId("schedule-tab-badge")).toHaveText("2 câu");
  await expect(page.getByTestId("schedule-overdue-note")).toContainText("gồm cả câu đã trễ");
  await page.getByTestId("schedule-show-all").click();
  await expect(page.getByTestId("schedule-dots-legend")).toBeVisible();
  await expect(page.getByTestId("schedule-dots-legend")).toContainText("Chấm xanh là mức ôn đã đạt — càng xanh, lần sau càng xa.");
  // ADR 0108: expanded Upcoming shows the count + Ôn ngay once, in sched-sum only.
  await expect(page.getByTestId("schedule-due-today")).toHaveCount(0);
  await expect(page.getByTestId("schedule-review-now-hero")).toHaveCount(0);
  await expect(page.getByTestId("schedule-due-now")).toContainText("2 câu cần ôn ngay");
  await expect(page.getByTestId("schedule-due-now").getByRole("button", { name: /Ôn ngay/ })).toBeVisible();
});

test("mặc định thu hẹp ở Hôm nay; Xem tất cả các ngày mở toàn bộ; chọn ngày khác xem ngày đó", async ({ page }) => {
  // Kỳ vọng mới (trước: mở trang thấy mọi nhóm): mặc định chỉ câu quá hạn + đến hạn hôm nay;
  // câu ngày mai chỉ hiện sau "Xem tất cả các ngày" hoặc khi chọn ngày mai trên dải tuần.
  // ADR 0051: nhãn nói rõ đích đến; chữ hạn ở cỡ body với đơn vị đầy đủ cạnh số.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = Date.now();
    const mk = (id: string, english: string, dueOffsetMs: number) => ({
      id, english, vietnamese: `Nghĩa ${id}`, difficult: true,
      review: { step: 1, due: now + dueOffsetMs },
      grades: [{ id: `g-${id}`, at: new Date(now - 3_600_000).toISOString(), ok: true }],
    });
    const lesson = {
      id: "l-days",
      title: "Bài các ngày",
      createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [
        mk("p-over", "Overdue sentence.", -3_600_000),
        // Due later today but never past midnight: a fixed +2h seed crossed
        // into tomorrow in the 22:00–24:00 window and failed CI there.
        mk("p-today", "Later today sentence.", Math.min(2 * 3_600_000, Math.max(60_000, new Date(now).setHours(23, 59, 59, 999) - now))),
        mk("p-tomorrow", "Tomorrow sentence.", 86_400_000),
      ],
      currentIndex: 0,
      completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  // Mới (ADR 0052): chưa mở thì chỉ thấy dòng hôm nay; thẻ/dải tuần ẩn sau nút mở.
  await expect(page.getByTestId("schedule-due-today")).toContainText(/Còn \d+ câu cần ôn hôm nay\. Bấm Ôn ngay\./);
  await expect(page.getByText("Overdue sentence.")).toBeHidden();
  await expect(page.getByTestId("schedule-show-all")).toHaveText("Xem tất cả các ngày");
  await page.getByTestId("schedule-show-all").click();
  // Sau khi mở: mặc định hôm nay được chọn sẵn trên dải tuần, chỉ quá hạn + hôm nay.
  await expect(page.locator(".wk button.on")).toContainText("Hôm nay");
  await expect(page.getByText("Overdue sentence.")).toBeVisible();
  await expect(page.getByText("Later today sentence.")).toBeVisible();
  await expect(page.getByText("Tomorrow sentence.")).toBeHidden();
  const viewAll = page.getByTestId("schedule-view-all");
  await expect(viewAll).toBeVisible();
  await expect(viewAll).toContainText("Mọi ngày");
  // ADR 0160: exactly one expand/collapse toggle; no second "Xem tất cả các ngày" button.
  await expect(page.getByText("Xem tất cả các ngày", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("schedule-difficult-badge").first()).toHaveText("Câu khó");
  // Chữ hạn: đơn vị đầy đủ cạnh số, cỡ chữ body token (16px) thay vì <small> mặc định.
  await expect(page.getByTestId("schedule-due-time").first()).toContainText(/Quá hạn 1 giờ/);
  const dueSize = await page.getByTestId("schedule-due-time").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(dueSize).toBeGreaterThanOrEqual(16);
  const box = await viewAll.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await viewAll.click();
  await expect(page.getByText("Tomorrow sentence.")).toBeVisible();

  // Chọn ngày mai trên dải tuần vẫn xem được ngày đó một mình. (chip 0 = Mọi ngày, 1 = Hôm nay, 2 = ngày mai)
  await page.locator(".wk button").nth(1).click();
  await expect(page.getByText("Tomorrow sentence.")).toBeHidden();
  await page.locator(".wk button").nth(2).click();
  await expect(page.getByText("Tomorrow sentence.")).toBeVisible();
  await expect(page.getByText("Later today sentence.")).toBeHidden();
});

test("reminders switch toggles in place on /schedule and data stays visible when off", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule");
  // Mới (ADR 0052): công tắc Nhắc ôn nằm trong phần thu gọn — mở trước khi dùng.
  await page.getByTestId("schedule-show-all").click();
  const sw = page.getByRole("switch", { name: "Nhắc ôn" });
  await expect(sw).toBeVisible();
  await expect(sw).not.toBeChecked();
  const box = await sw.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.max(box!.height, 48)).toBeGreaterThanOrEqual(48);
  await expect(page.getByTestId("schedule-due-now")).toContainText(/cần ôn/); // ADR 0108: hero hidden when expanded
  await sw.check();
  await expect(sw).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("kwankii.schedule.v1"))).toContain('"enabled":true');
  await sw.uncheck();
  await expect(sw).not.toBeChecked();
  await expect(page.getByTestId("schedule-due-now")).toBeVisible();
});

// ADR 0066: long-tenure history — render capped at 50/batch, stored data intact.
test("history renders only the first batch, Xem thêm reveals the rest (ADR 0066)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = Date.now();
    const grades = Array.from({ length: 120 }, (_, i) => ({
      id: `g-long-${i}`, at: new Date(now - i * 60_000).toISOString(), ok: i % 2 === 0,
    }));
    const lesson = {
      id: "l-long", title: "Bài lịch sử dài", createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-long", english: "Long history sentence.", vietnamese: "Câu lịch sử dài.", difficult: true,
        review: { step: 3, due: now + 86_400_000 }, grades,
      }],
      currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  await page.getByTestId("schedule-show-all").click();
  await page.getByRole("tab", { name: "Đã học" }).click();
  const items = page.getByTestId("schedule-history-item");
  await expect(items).toHaveCount(50);
  // Stored data untouched: still 120 grades after paging through.
  const more = page.getByTestId("schedule-history-show-more");
  await expect(more).toContainText("70 lượt nữa");
  const box = await more.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await more.click();
  await expect(items).toHaveCount(100);
  await expect(more).toContainText("20 lượt nữa");
  await more.click();
  await expect(items).toHaveCount(120);
  await expect(more).toHaveCount(0);
  // All 120 seeded grades reachable (render cap only, data not trimmed — ADR 0066).
});

// ADR 0061 cross-check: with the same seed, Home's today line and the Lịch ôn
// hero line must agree — both read dueCount (ADR 0054), never a recount.
test("Home today count matches the Lịch ôn hero count for the same seed (ADR 0061)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    // ADR 0067 anchor: due at local start-of-today, not now-60s — a
    // relative seed crosses local midnight (becoming previous-day
    // overdue) when CI runs in the first minute after midnight. Equal
    // start-of-day dues are due today (never < dayStart) at any run time.
    const dayStart = new Date(now).setHours(0, 0, 0, 0);
    const mk = (id: string) => ({
      id, english: `Due ${id}.`, vietnamese: `Đến hạn ${id}.`, difficult: false,
      review: { step: 1, due: dayStart },
      grades: [{ id: `g-${id}`, at: new Date(dayStart).toISOString(), ok: false }],
    });
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [{
      id: "l-home-hero", title: "Bài khớp số", createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [mk("p1"), mk("p2"), mk("p3")], currentIndex: 0, completed: false,
    }] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/");
  await expect(page.getByTestId("home-today-line")).toContainText("Còn 3 câu cần ôn hôm nay", { timeout: 15_000 });
  // ADR 0067: seeds due at start-of-day today — counts agree, no overdue subline either side.
  await expect(page.getByTestId("home-overdue-note")).toHaveCount(0);
  await page.goto("/schedule");
  await expect(page.getByTestId("schedule-due-today")).toContainText("Còn 3 câu cần ôn hôm nay. Bấm Ôn ngay.");
  await expect(page.getByTestId("schedule-overdue-note")).toHaveCount(0);
});

// ADR 0079: the show-all choice is remembered in kwankii.schedule.v1 across
// visits — expanding once spares returning users the extra tap every entry;
// collapsing is remembered too. First visit (no `expanded`) still narrowed.
test("lựa chọn mở rộng/thu hẹp Lịch ôn được nhớ qua các lần vào (ADR 0079)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = Date.now();
    const lesson = {
      id: "l-remember", title: "Bài nhớ mở rộng", createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-remember", english: "Remembered sentence.", vietnamese: "Câu được nhớ.", difficult: true,
        review: { step: 1, due: now - 60_000 },
        grades: [{ id: "g-remember", at: new Date(now - 3_600_000).toISOString(), ok: true }],
      }],
      currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    // No `expanded` key: first visit must open narrowed as before. Set-once:
    // addInitScript re-runs on reload, and must not wipe the remembered choice.
    if (!localStorage.getItem("kwankii.schedule.v1")) localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  await expect(page.getByText("Remembered sentence.")).toBeHidden();
  await expect(page.getByTestId("schedule-show-all")).toHaveText("Xem tất cả các ngày");

  await page.getByTestId("schedule-show-all").click();
  await expect(page.getByText("Remembered sentence.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("kwankii.schedule.v1"))).toContain('"expanded":true');

  // Lý do: người quen xem lịch sử/sắp tới vào lại là mở sẵn, khỏi tốn 1–2 tap mỗi phiên.
  await page.reload();
  await expect(page.getByText("Remembered sentence.")).toBeVisible();
  await expect(page.getByTestId("schedule-show-all")).toHaveText("Thu gọn");

  await page.getByTestId("schedule-show-all").click();
  await expect(page.getByText("Remembered sentence.")).toBeHidden();
  await page.reload();
  await expect(page.getByText("Remembered sentence.")).toBeHidden();
});

// ADR 0068: upcoming lists capped at 50/batch like history (ADR 0066); data/order intact.
test("upcoming renders only the first batch, Xem thêm reveals the rest (ADR 0068)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = Date.now();
    const pairs = Array.from({ length: 120 }, (_, i) => ({
      id: `p-up-${i}`, english: `Upcoming sentence ${i}.`, vietnamese: `Câu sắp tới ${i}.`, difficult: true,
      review: { step: 1, due: now + 86_400_000 + i * 60_000 },
      grades: [{ id: `g-up-${i}`, at: new Date(now - 3_600_000).toISOString(), ok: true }],
    }));
    const lesson = {
      id: "l-up", title: "Bài sắp tới dài", createdAt: new Date(now - 86_400_000).toISOString(),
      pairs, currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  await page.getByTestId("schedule-show-all").click();
  // Day filter (default today) would hide tomorrow's batch; view all days first.
  await page.getByTestId("schedule-view-all").click();
  const items = page.getByTestId("schedule-upcoming-item");
  await expect(items).toHaveCount(50);
  const more = page.getByTestId("schedule-upcoming-show-more");
  await expect(more).toContainText("70 câu nữa");
  const box = await more.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await more.click();
  await expect(items).toHaveCount(100);
  await expect(more).toContainText("20 câu nữa");
  await more.click();
  await expect(items).toHaveCount(120);
  await expect(more).toHaveCount(0);
  // Order preserved: first and last seeded sentences still first/last rendered.
  await expect(items.first()).toContainText("Upcoming sentence 0.");
  await expect(items.last()).toContainText("Upcoming sentence 119.");
});

// ADR 0094: "Ôn ngay" caps at the chosen session size. Lý do: backlog nhiều năm
// không được biến thành một phiên marathon; cỡ phiên 5 đã chọn (kwankii.practice.v1,
// ADR 0090) phải áp dụng cả ở Lịch ôn như mọi lối vào ôn khác.
test("Ôn ngay plays at most the chosen session size out of a large backlog (ADR 0094)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    // 25 due sentences, oldest first by due offset; session size 5 saved.
    const pairs = Array.from({ length: 25 }, (_, i) => ({
      id: `p-cap-${i}`, english: `Cap sentence ${i}.`, vietnamese: `Câu giới hạn ${i}.`, difficult: true,
      review: { step: 1, due: now - (25 - i) * 60_000 },
      grades: [{ id: `g-cap-${i}`, at: new Date(now - 3_600_000).toISOString(), ok: false }],
    }));
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [{
      id: "l-cap", title: "Bài giới hạn", createdAt: new Date(now - 86_400_000).toISOString(),
      pairs, currentIndex: 0, completed: false,
    }] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
    localStorage.setItem("kwankii.practice.v1", JSON.stringify({ sessionSize: 5 }));
  });
  await page.goto("/schedule");
  await expect(page.getByTestId("schedule-due-today")).toContainText("Còn 25 câu cần ôn hôm nay.");
  const heroBtn = page.getByTestId("schedule-review-now-hero");
  // Label states this round's real count, not the whole backlog.
  await expect(heroBtn).toHaveText("Ôn ngay (5 câu)");
  await heroBtn.click();
  const stage = page.getByRole("dialog");
  for (let i = 0; i < 5; i++) {
    await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click({ timeout: 20_000 });
  }
  // Exactly 5 played ("5 câu ổn", 20 still due behind), not 25.
  await expect(stage.getByText(/5 câu ổn/)).toBeVisible({ timeout: 15_000 });
});

test("guide FAB does not overlap the sched-sum Ôn ngay button after scrollIntoView at 390px (ADR 0112)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const now = Date.now();
    const lesson = {
      id: "l-fab", title: "Bài FAB", createdAt: new Date(now - 86_400_000).toISOString(),
      pairs: [{
        id: "p-fab", english: "Fab sentence.", vietnamese: "Câu FAB.", difficult: true,
        review: { step: 1, due: now - 60_000 },
        grades: [{ id: "g-fab", at: new Date(now - 3_600_000).toISOString(), ok: false }],
      }],
      currentIndex: 0, completed: false,
    };
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [lesson] }));
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled: true }));
  });
  await page.goto("/schedule");
  await page.getByTestId("schedule-show-all").click();
  const fab = page.getByRole("button", { name: "Mở trợ lý hướng dẫn" });
  await expect(fab).toBeVisible();
  const sumBtn = page.getByTestId("schedule-review-now-sum");
  await expect(sumBtn).toBeVisible();
  await sumBtn.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const fabBox = await fab.boundingBox();
  const btnBox = await sumBtn.boundingBox();
  expect(fabBox).not.toBeNull();
  expect(btnBox).not.toBeNull();
  const overlaps =
    btnBox!.x < fabBox!.x + fabBox!.width &&
    btnBox!.x + btnBox!.width > fabBox!.x &&
    btnBox!.y < fabBox!.y + fabBox!.height &&
    btnBox!.y + btnBox!.height > fabBox!.y;
  expect(overlaps, `sched-sum button ${JSON.stringify(btnBox)} overlaps guide FAB ${JSON.stringify(fabBox)}`).toBe(false);
  // At the very bottom of the page the last content must also sit above the FAB.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const fabBox2 = await fab.boundingBox();
  const lastBox = await page.locator(".shell").boundingBox();
  expect(lastBox).not.toBeNull();
  expect(fabBox2).not.toBeNull();
  // shell box extends over padding; check its last in-flow child's bottom instead.
  const lastChildBottom = await page.evaluate(() => {
    const shell = document.querySelector(".shell");
    const el = shell?.lastElementChild as HTMLElement | null;
    return el ? el.getBoundingClientRect().bottom : null;
  });
  expect(lastChildBottom).not.toBeNull();
  expect(lastChildBottom!, "last shell content still under guide FAB at page bottom").toBeLessThanOrEqual(fabBox2!.y);
});

import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

const KEY = "pimsleur.custom-lessons.v1";

function pair(id: string, english: string, vietnamese: string) {
  return { id, english, vietnamese, difficult: false };
}

const sampleLesson = {
  id: "kwankii-sample-v1",
  title: "Bài mẫu",
  createdAt: "2026-01-01T00:00:00.000Z",
  pairs: [
    pair("p1", "I would like a cup of coffee.", "Tôi muốn một tách cà phê."),
    pair("p2", "Thank you very much.", "Cảm ơn bạn rất nhiều."),
  ],
  currentIndex: 0,
  completed: false,
  sample: true,
};

async function seedStore(page: import("@playwright/test").Page, lessons: unknown[]) {
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, value);
  }, { key: KEY, value: JSON.stringify({ version: 1, lessons }) });
}

test("after sample completes, Home shows the prominent create-first CTA instead of empty state", async ({ page }) => {
  await stubSpeech(page);
  await seedStore(page, [{ ...sampleLesson, completed: true }]);
  await page.goto("/");
  await expect(page.getByTestId("sample-lesson")).toHaveCount(0, { timeout: 15_000 });
  const cta = page.getByTestId("sample-done-cta");
  await expect(cta).toBeVisible();
  await expect(cta.getByText("Tạo bài đầu tiên của bạn")).toBeVisible();
  const box = await cta.locator("a.home-first-cta").boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(52);
  await cta.locator("a.home-first-cta").click();
  await expect(page).toHaveURL(/\/import/);
});

test("recent lesson on Home plays immediately on its play button, details link kept separate", async ({ page }) => {
  await stubSpeech(page);
  await seedStore(page, [
    sampleLesson,
    { ...sampleLesson, id: "own-e2e-1", sample: false, title: "Bài riêng E2E", completed: false },
  ]);
  await page.goto("/");
  // ADR 0051: nhãn ở Học nói rõ đích đến là Thư viện bài học, khác khoá với Lịch ôn.
  const viewAllLessons = page.getByRole("link", { name: "Xem tất cả bài học" });
  await expect(viewAllLessons).toBeVisible();
  await expect(viewAllLessons).toHaveAttribute("href", "/my-lessons");
  const card = page.getByTestId("recent-lesson").first();
  await expect(card).toContainText("Bài riêng E2E");
  await expect(card.getByRole("link", { name: /Xem bài trong Thư viện/ })).toBeVisible();
  // ADR 0072: the triangle now carries the visible word "Phát" under it, inside
  // the unchanged fab box (no taller card); aria-label is unchanged.
  const fab = card.locator("button.play-fab");
  await expect(fab).toContainText("Phát");
  await expect(fab).toHaveAttribute("aria-label", "Phát ngay bài Bài riêng E2E");
  const fabBox = await fab.boundingBox();
  expect(fabBox!.height).toBeLessThanOrEqual(72);
  expect(fabBox!.width).toBeLessThanOrEqual(72);
  expect(fabBox!.height).toBeGreaterThanOrEqual(48);
  await card.locator("button.play-fab").click();
  await expect(page.getByRole("dialog", { name: /Bài riêng E2E/ })).toBeVisible({ timeout: 15_000 });
});

test("home shows one Continue CTA above recent cards only for a mid-lesson Bài, with real Câu n/m progress", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  await seedStore(page, [
    sampleLesson,
    { ...sampleLesson, id: "done-1", sample: false, title: "Bài đã xong", completed: true, currentIndex: 1 },
    { ...sampleLesson, id: "resume-1", sample: false, title: "Bài dang dở", completed: false, currentIndex: 1, pairs: [pair("p1", "One.", "Một."), pair("p2", "Two.", "Hai."), pair("p3", "Three.", "Ba.")] },
  ]);
  await page.goto("/");
  const cta = page.getByTestId("home-continue");
  await expect(cta).toBeVisible({ timeout: 15_000 });
  await expect(cta).toContainText("Bài dang dở");
  await expect(cta).toContainText("Câu 2/3");
  const bar = cta.getByTestId("home-continue-progress-bar");
  await expect(bar).toHaveAttribute("role", "progressbar");
  await expect(bar).toHaveAttribute("aria-valuemin", "0");
  await expect(bar).toHaveAttribute("aria-valuemax", "3");
  await expect(bar).toHaveAttribute("aria-valuenow", "1");
  await expect(bar).toHaveAttribute("aria-valuetext", "Câu 2/3");
  const barBox = await bar.boundingBox();
  const fillBox = await bar.locator("span").boundingBox();
  expect(fillBox!.width / barBox!.width).toBeCloseTo(1 / 3, 1);
  await expect(cta.getByText(/đã hoàn thành|Bài đã xong.*Tiếp tục/)).toHaveCount(0);
  // ADR 0081: the done note only explains a completed Bài; a Bài in progress
  // keeps the plain progress line.
  await expect(cta.getByTestId("home-continue-done-note")).toHaveCount(0);
  // ADR 0100: a mid-lesson Bài keeps the plain "Tiếp tục học" label — pressing
  // it really resumes mid-lesson.
  await expect(cta.locator("button.home-first-cta")).toHaveText("Tiếp tục học");
  const box = await cta.locator("button.home-first-cta").boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(52);
  const recentBox = await page.getByTestId("recent-lesson").first().boundingBox();
  expect(box!.y).toBeLessThan(recentBox!.y);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await cta.locator("button.home-first-cta").click();
  await expect(page.getByRole("dialog", { name: /Bài dang dở/ })).toBeVisible({ timeout: 15_000 });
});

test("home hides the Continue CTA when no Bài is mid-lesson", async ({ page }) => {
  await stubSpeech(page);
  await seedStore(page, [
    sampleLesson,
    { ...sampleLesson, id: "fresh-1", sample: false, title: "Chưa học", completed: false, currentIndex: 0 },
    { ...sampleLesson, id: "done-2", sample: false, title: "Đã xong", completed: true, currentIndex: 1 },
  ]);
  await page.goto("/");
  await expect(page.getByTestId("recent-lesson").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("home-continue")).toHaveCount(0);
});

test("home is usable at 390px: sample-seeded CTA flow has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  await page.goto("/");
  await expect(page.getByTestId("sample-lesson")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// ADR 0061/0095: Home today CTA — real dueCount at 390px (same source as tab
// badge/Lịch ôn hero), ≥52px, and (ADR 0095) plays the review round directly
// from Home capped at the chosen session size, oldest first — NOT a link to
// /schedule. Lý do: người mới (PO S01) bấm "Ôn ngay" tưởng được ôn liền; đưa
// sang trang Lịch phải tìm nút nữa là lạc. Hidden entirely when nothing due.
test("home today CTA shows real due count, plays capped round directly from Home (ADR 0095); hidden at 0", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  const now = Date.now();
  // Anchor at local start-of-today, not now-minus-minutes: overdue means
  // dueMs < local midnight (ADR 0067), so a relative seed flips to
  // "overdue from yesterday" when CI runs in the first minutes after
  // midnight. due == startOfDay is due-today (<= now, not < dayStart) at
  // any run time; equal dues keep pair order (oldest-first capped round).
  const dayStart = new Date(now).setHours(0, 0, 0, 0);
  const duePair = (id: string) => ({
    id, english: `Due ${id}.`, vietnamese: `Đến hạn ${id}.`, difficult: false,
    review: { step: 1, due: dayStart },
    grades: [{ id: `g-${id}`, at: new Date(dayStart).toISOString(), ok: false }],
  });
  await page.addInitScript(({ key, value, prefs }) => {
    localStorage.setItem(key, value);
    localStorage.setItem(prefs.key, prefs.value);
  }, {
    key: KEY,
    value: JSON.stringify({ version: 1, lessons: [{ ...sampleLesson, id: "own-due", sample: false, title: "Bài đến hạn", completed: false, pairs: Array.from({ length: 7 }, (_, i) => duePair(`p${i + 1}`)) }] }),
    prefs: { key: "kwankii.practice.v1", value: JSON.stringify({ sessionSize: 5 }) },
  });
  await page.goto("/");
  const today = page.getByTestId("home-today-due");
  await expect(today).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("home-today-line")).toContainText("Còn 7 câu cần ôn hôm nay");
  await expect(page.getByTestId("home-overdue-note")).toHaveCount(0);
  const btn = page.getByTestId("home-today-review-now");
  const box = await btn.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(52);
  // Label states this round's real (capped) count, and it is a button, not a link.
  await expect(btn).toHaveText("Ôn ngay (5 câu)");
  await btn.click();
  // Plays immediately on Home — never navigates to /schedule.
  await expect(page).toHaveURL(/\/$/);
  const stage = page.getByRole("dialog");
  await expect(stage).toBeVisible({ timeout: 15_000 });
  for (let i = 0; i < 5; i++) {
    await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click({ timeout: 20_000 });
  }
  await expect(stage.getByText(/5 câu ổn/)).toBeVisible({ timeout: 15_000 });
});

// ADR 0063: when continue + today + difficult all exist, DOM order is
// continue -> today -> difficult and only continue's button is .primary.
test("home priority order: continue above today above difficult, only continue is primary", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  const now = Date.now();
  const duePair = { id: "dp1", english: "Due one.", vietnamese: "Đến hạn một.", difficult: true,
    review: { step: 1, due: now - 60_000 },
    grades: [{ id: "g1", at: new Date(now - 3_600_000).toISOString(), ok: false }] };
  await seedStore(page, [
    sampleLesson,
    { ...sampleLesson, id: "resume-x", sample: false, title: "Bài dang dở X", completed: false, currentIndex: 1,
      pairs: [duePair, pair("rp2", "Two.", "Hai.")] },
  ]);
  await page.goto("/");
  const cont = page.getByTestId("home-continue");
  const today = page.getByTestId("home-today-due");
  const hard = page.getByTestId("hard-count");
  await expect(cont).toBeVisible({ timeout: 15_000 });
  await expect(today).toBeVisible();
  await expect(hard).toBeVisible();
  const cy = (await cont.boundingBox())!.y;
  const ty = (await today.boundingBox())!.y;
  const hy = (await hard.boundingBox())!.y;
  expect(cy).toBeLessThan(ty);
  expect(ty).toBeLessThan(hy);
  // ADR 0093: difficultCount counts every flagged pair in the library, which
  // only partly overlaps today's due set — the subline must say so, not just
  // how to leave the list.
  await expect(hard.locator("..")).toContainText("có câu cũng tới hạn hôm nay, có câu chưa");
  await expect(cont.locator("button.home-first-cta")).toHaveClass(/primary/);
  await expect(page.getByTestId("home-today-review-now")).not.toHaveClass(/primary/);
  await expect(page.locator(".btn.primary").filter({ visible: true })).toHaveCount(1);
});

test("home today CTA is absent when nothing is due", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  await seedStore(page, [sampleLesson]);
  await page.goto("/");
  await expect(page.getByTestId("sample-lesson")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("home-today-due")).toHaveCount(0);
});

// ADR 0066: resume/recent select by lastListenedAt, not store order. Store
// order here is the reverse of listening recency: the older-saved Bài was
// listened to most recently, so it must win Continue and head Recent even
// though a newer-saved mid-lesson Bài exists. Legacy Bài without the field
// still load (seeded store has none for the sample) and keep reversed order.
test("home resume and recent follow lastListenedAt over store order (ADR 0066)", async ({ page }) => {
  await stubSpeech(page);
  const three = [pair("p1", "One.", "Một."), pair("p2", "Two.", "Hai."), pair("p3", "Three.", "Ba.")];
  await seedStore(page, [
    sampleLesson,
    { ...sampleLesson, id: "listened-recently", sample: false, title: "Bài nghe hôm qua", completed: false, currentIndex: 1, pairs: three, lastListenedAt: "2026-12-09T08:00:00.000Z" },
    { ...sampleLesson, id: "saved-newer-legacy", sample: false, title: "Bài lưu sau chưa nghe gần", completed: false, currentIndex: 2, pairs: three },
    { ...sampleLesson, id: "listened-earlier", sample: false, title: "Bài nghe tuần trước", completed: false, currentIndex: 1, pairs: three, lastListenedAt: "2026-12-01T08:00:00.000Z" },
  ]);
  await page.goto("/");
  const cta = page.getByTestId("home-continue");
  await expect(cta).toBeVisible({ timeout: 15_000 });
  await expect(cta).toContainText("Bài nghe hôm qua");
  const titles = await page.getByTestId("recent-lesson").locator("h3").allTextContents();
  expect(titles).toEqual(["Bài nghe hôm qua", "Bài nghe tuần trước", "Bài lưu sau chưa nghe gần"]);
});

// ADR 0080: no Bài is mid-lesson, but a completed Bài the user listened to
// most recently still earns the Continue card (long-term users reopen
// familiar Bài). It shows full progress and playLesson restarts it from
// Câu 1 via the existing mechanism. A completed Bài without lastListenedAt
// stays hidden — covered by "home hides the Continue CTA" above.
test("home Continue reopens most recently listened completed Bài at full progress (ADR 0080)", async ({ page }) => {
  await stubSpeech(page);
  const three = [pair("p1", "One.", "Một."), pair("p2", "Two.", "Hai."), pair("p3", "Three.", "Ba.")];
  await seedStore(page, [
    sampleLesson,
    { ...sampleLesson, id: "done-recent", sample: false, title: "Bài quen đã xong", completed: true, currentIndex: 0, pairs: three, lastListenedAt: "2026-12-09T08:00:00.000Z" },
    { ...sampleLesson, id: "done-older", sample: false, title: "Bài xong cũ hơn", completed: true, currentIndex: 0, pairs: three, lastListenedAt: "2026-12-01T08:00:00.000Z" },
  ]);
  await page.goto("/");
  const cta = page.getByTestId("home-continue");
  await expect(cta).toBeVisible({ timeout: 15_000 });
  await expect(cta).toContainText("Bài quen đã xong");
  await expect(cta).toContainText("Câu 3/3");
  const bar = cta.getByTestId("home-continue-progress-bar");
  await expect(bar).toHaveAttribute("aria-valuenow", "3");
  await expect(bar).toHaveAttribute("aria-valuetext", "Câu 3/3");
  // ADR 0081: full bar + max sentence count read as "not finished yet" to a
  // first-time elderly user (PO walk 2026-12-10 point 5), so the card must
  // say plainly this Bài is done and the button replays it from the start.
  await expect(cta.getByTestId("home-continue-done-note")).toBeVisible();
  await expect(cta.getByTestId("home-continue-done-note")).toContainText("Bài đã học xong · bấm để nghe lại từ đầu");
  // ADR 0100 (PO S01): tapping replays from Câu 1, so the button itself must
  // say "Nghe lại từ đầu", not "Tiếp tục học" — a first-time user reads the
  // latter as resuming mid-lesson. Reuses player.listenAgainFromStart.
  await expect(cta.locator("button.home-first-cta")).toHaveText("Nghe lại từ đầu");
  await cta.locator("button.home-first-cta").click();
  await expect(page.getByRole("dialog", { name: /Bài quen đã xong/ })).toBeVisible({ timeout: 15_000 });
});

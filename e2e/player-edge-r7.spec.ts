import { expect, test } from "@playwright/test";
import { stubFailingSpeech, stubSpeech } from "./fixtures/speech";

// r7 player-edge (C-edge 6.5/10 + A-desktop peer findings):
// 1) audio-error toast fits viewport at 390 + 360 (no clipped edges)
// 2) prev at first / next at last sentence look disabled, targets stay >=44px
// 3) no SpeechRecognition -> speak step shows self-grade note immediately
// 4) seek commits on pointer release (header sentence jumps in same step)
// 5) rate/sleep/repeat popovers (anchored above chips row) never cover play;
//    (tour kept per owner correction — hidden during playback/grade, ADR 0176)

async function seed(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const lessons = [{
      id: "edge-1", title: "Bài mép", createdAt: "2026-01-01T00:00:00.000Z",
      pairs: [1, 2, 3, 4].map((n) => ({
        id: `p${n}`, english: `Sentence number ${n} for the edge player.`,
        vietnamese: `Câu số ${n} cho trình phát mép.`, difficult: false,
      })),
      currentIndex: 0, completed: false, sample: false,
    }];
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  });
}

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const w of [390, 360]) {
  test(`audio-error toast fits ${w}px viewport`, async ({ page }) => {
    await stubFailingSpeech(page, 1);
    await seed(page);
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto("/");
    await page.getByTestId("recent-lesson").locator("button.play-fab").click();
    const notice = page.getByTestId("stage-notice");
    await expect(notice).toBeVisible({ timeout: 15_000 });
    const box = await notice.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x, "left edge inside viewport").toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, "right edge inside viewport").toBeLessThanOrEqual(w);
  });
}

test("prev/next look disabled at first/last sentence, targets stay >=44px", async ({ page }) => {
  await stubSpeech(page);
  await seed(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("recent-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  const prev = stage.getByTestId("stage-prev");
  await expect(prev).toBeVisible({ timeout: 15_000 });
  await expect(prev).toBeDisabled();
  const prevStyle = await prev.evaluate((el) => {
    const s = getComputedStyle(el); const r = el.getBoundingClientRect();
    return { opacity: s.opacity, cursor: s.cursor, h: r.height, w: r.width };
  });
  expect(Number(prevStyle.opacity)).toBeLessThan(1);
  expect(prevStyle.cursor).toBe("not-allowed");
  expect(Math.min(prevStyle.h, prevStyle.w)).toBeGreaterThanOrEqual(44);

  // seek to last sentence (75%+ of a 4-sentence range), then Next is disabled-looking
  const seek = stage.getByTestId("stage-seek");
  await seek.focus();
  await page.keyboard.press("End");
  await expect(stage.locator("h2")).toContainText("4/4", { timeout: 10_000 });
  const next = stage.getByTestId("stage-next");
  await expect(next).toBeDisabled();
  const nextStyle = await next.evaluate((el) => {
    const s = getComputedStyle(el); const r = el.getBoundingClientRect();
    return { opacity: s.opacity, cursor: s.cursor, h: r.height, w: r.width };
  });
  expect(Number(nextStyle.opacity)).toBeLessThan(1);
  expect(nextStyle.cursor).toBe("not-allowed");
  expect(Math.min(nextStyle.h, nextStyle.w)).toBeGreaterThanOrEqual(44);
});

test("no SpeechRecognition: speak step shows self-grade note early", async ({ page }) => {
  await stubSpeech(page); // defines SpeechRecognition = undefined
  await seed(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("recent-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("no-speech-recognition-note")).toBeVisible({ timeout: 20_000 });
  await expect(stage.getByTestId("no-speech-recognition-note")).toContainText("tự chấm");
});

test("rate popover opens above chips and does not cover the play button", async ({ page }) => {
  await stubSpeech(page);
  await seed(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByTestId("recent-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-rate")).toBeVisible({ timeout: 15_000 });
  await stage.getByTestId("stage-rate").click();
  const picker = stage.getByTestId("stage-rate-picker");
  await expect(picker).toBeVisible({ timeout: 10_000 });
  const play = stage.locator(".player-transport-row").first();
  const [pb, kb] = [await play.boundingBox(), await picker.boundingBox()];
  expect(pb).not.toBeNull(); expect(kb).not.toBeNull();
  expect(overlaps(pb!, kb!), "rate picker must not cover play").toBe(false);
});

// r7 B-mobile follow-ups (PR #293): tour must never cover the grade window;
// stage rate popover stays inside the viewport at 360/390; reveal transport
// prev/replay/next share one row; mini-player is exactly 1 row at 360px (ADR 0178).

test("player tour never appears over the grade window (ADR 0176)", async ({ page }) => {
  await stubSpeech(page);
  await seed(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("recent-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("player-tour")).toHaveCount(0);
});

for (const w of [360, 390]) {
  test(`stage rate popover fits ${w}px viewport`, async ({ page }) => {
    await stubSpeech(page);
    await seed(page);
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto("/");
    await page.getByTestId("recent-lesson").locator("button.play-fab").click();
    const stage = page.getByRole("dialog");
    await expect(stage.getByTestId("stage-rate")).toBeVisible({ timeout: 15_000 });
    await stage.getByTestId("stage-rate").click();
    const picker = stage.getByTestId("stage-rate-picker");
    await expect(picker).toBeVisible({ timeout: 10_000 });
    const box = await picker.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(w);
  });
}

test("reveal transport prev/replay/next share one row at 360px", async ({ page }) => {
  await stubSpeech(page);
  await seed(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.getByTestId("recent-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 25_000 });
  const tops: number[] = [];
  for (const id of ["stage-prev", "stage-replay-sentence", "stage-next"]) {
    const b = await stage.getByTestId(id).boundingBox();
    expect(b, id).not.toBeNull();
    tops.push(Math.round(b!.y));
  }
  expect(new Set(tops).size, `prev/replay/next tops ${tops}`).toBe(1);
});

test("mini-player at 360px is exactly 1 row (ADR 0178)", async ({ page }) => {
  await stubSpeech(page);
  await seed(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.getByTestId("recent-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-rate")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible({ timeout: 10_000 });
  const rows = new Set<number>();
  for (const btn of await mini.getByRole("button").all()) {
    const b = await btn.boundingBox();
    if (b) rows.add(Math.round(b.y / 8) * 8);
  }
  expect(rows.size, `mini rows ${[...rows]}`).toBe(1);
  await expect(mini.getByTestId("mini-rate-hint")).toHaveCount(0);
});

// ADR 0177: JSON hint fields must render — pair.note and per-token notes
// appear under the sentence on the player stage (shared sentence-rich
// components also used by practice + import preview).

test("pair note and token note render on the player stage (ADR 0177)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const lessons = [{
      id: "note-1", title: "Bài có ghi chú", createdAt: "2026-01-01T00:00:00.000Z",
      pairs: [{
        id: "p1", english: "Sentence number 1 for the edge player.",
        vietnamese: "Câu số 1 cho trình phát mép.", difficult: false,
        note: "Đọc chậm từ Sentence, nhấn vào number.",
        tokens: [
          { text: "Sentence", startChar: 0, endChar: 8, note: "từ mở đầu, đọc rõ âm S" },
          { text: "number", startChar: 9, endChar: 15, note: "nhấn trọng âm NUM" },
        ],
      }],
      currentIndex: 0, completed: false, sample: false,
    }];
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("recent-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-rate")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  await page.getByTestId("mini-player").getByRole("button", { name: /Mở trình phát/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("pair-note")).toContainText("Đọc chậm từ Sentence, nhấn vào number.");
  const tokenNotes = dialog.getByTestId("token-notes");
  await expect(tokenNotes).toContainText("Sentence");
  await expect(tokenNotes).toContainText("từ mở đầu, đọc rõ âm S");
  await expect(tokenNotes).toContainText("number");
  await expect(tokenNotes).toContainText("nhấn trọng âm NUM");
  await expect(dialog.getByTestId("token-note")).toHaveCount(2);
});

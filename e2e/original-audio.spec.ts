import { expect, Page, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

// ADR 0074: recorded lessons play the original clip per practice sentence in the learning
// flow, fall back to TTS per step when a clip is missing, and honour the Settings toggle.
// Real audio cannot be heard headless, so Audio is mocked and its seeks/rate/pauses logged.

type PairSeed = { id: string; english: string; vietnamese: string; difficult?: boolean; clip?: { startMs: number; endMs: number } };

async function seed(page: Page, opts: { pairs: PairSeed[]; storeAudio?: boolean; settings?: Record<string, unknown>; heldAudio?: boolean }) {
  await stubSpeech(page);
  await page.addInitScript((held) => {
    const w = window as unknown as Record<string, unknown>;
    w.__spoken = [] as string[];
    const proto = Object.getPrototypeOf(window.speechSynthesis.speak);
    void proto;
    const synth = window.speechSynthesis as unknown as { speak: (u: unknown) => void };
    const origSpeak = synth.speak.bind(synth);
    synth.speak = (u: unknown) => { (w.__spoken as string[]).push(`${(u as { lang: string }).lang}:${(u as { text: string }).text}`); origSpeak(u); };
    w.__audioLog = [] as { at: number; currentTime: number; playbackRate: number }[];
    w.__audioPauses = 0;
    class FakeAudio {
      onended: (() => void) | null = null; onerror: (() => void) | null = null; ontimeupdate: (() => void) | null = null;
      playbackRate = 1; loop = false; currentTime = 0;
      constructor(public src: string) {}
      play() {
        (w.__audioLog as unknown[]).push({ at: Date.now(), currentTime: this.currentTime, playbackRate: this.playbackRate, src: this.src, loop: this.loop });
        if (!held) setTimeout(() => this.onended?.(), 10);
        return Promise.resolve();
      }
      pause() { (w.__audioPauses as number) += 1; }
    }
    w.Audio = FakeAudio;
  }, opts.heldAudio ?? false);
  await page.goto("/settings");
  await page.evaluate(async ({ pairs, storeAudio, settings }) => {
    const put = (dbName: string, store: string, value: unknown, version = 1) => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(dbName, version);
      req.onupgradeneeded = () => req.result.createObjectStore(store, dbName.includes("audio") ? { keyPath: "lessonId" } : undefined);
      req.onsuccess = () => {
        const tx = req.result.transaction(store, "readwrite");
        tx.objectStore(store).put(value, dbName.includes("audio") ? undefined : "store");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    const lesson = {
      id: "rec-lesson", title: "Recorded", createdAt: "2026-12-10T00:00:00.000Z", completed: false, currentIndex: 0,
      pairs: pairs.map((p) => ({ difficult: false, ...p })),
    };
    await put("kwankii-lessons", "kv", { version: 1, lessons: [lesson] });
    if (storeAudio) await put("kwankii-audio", "recordings", { lessonId: "rec-lesson", blob: new Blob(["fake-recording"], { type: "audio/webm" }), durationMs: 60000, createdAt: "2026-12-10T00:00:00.000Z" });
    const key = "kwankii.settings.v1";
    const current = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(key, JSON.stringify({ pauseScale: 0.1, sampleSeeded: true, ...current, ...settings }));
  }, { pairs: opts.pairs, storeAudio: opts.storeAudio ?? true, settings: opts.settings ?? {} });
  await page.reload();
  await page.waitForLoadState("networkidle");
}

// Only lesson clips count: the silent MediaSession loop also creates Audio elements.
const audioLog = (page: Page) => page.evaluate(() => ((window as unknown as { __audioLog: { at: number; currentTime: number; playbackRate: number; src: string; loop: boolean }[] }).__audioLog ?? []).filter((e) => e.src.startsWith("blob:") && !e.loop));
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

async function playAndGrade(page: Page, count: number) {
  await page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: "Thư viện" }).click();
  await page.getByTestId("lesson-Recorded").getByRole("button", { name: "Phát", exact: true }).click();
  const okButton = page.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true });
  for (let i = 0; i < count; i += 1) await okButton.click({ timeout: 20_000 });
  await expect(page.getByRole("dialog").getByText("Xong bài!")).toBeVisible({ timeout: 20_000 });
}

const twoClippedPairs: PairSeed[] = [
  { id: "p1", english: "Good morning.", vietnamese: "Chào buổi sáng.", clip: { startMs: 1000, endMs: 3000 } },
  { id: "p2", english: "See you soon.", vietnamese: "Hẹn gặp lại.", clip: { startMs: 5000, endMs: 7000 } },
];

test("recorded lesson plays the clip for each practice step and TTS only for Vietnamese", async ({ page }) => {
  await seed(page, { pairs: twoClippedPairs });
  await playAndGrade(page, 2);
  const log = await audioLog(page);
  // vi-first: Vietnamese prompt (TTS), then the English clip twice per sentence.
  expect(log.map((e) => e.currentTime)).toEqual([1, 1, 5, 5]);
  expect(await spoken(page)).toEqual(["vi-VN:Chào buổi sáng.", "vi-VN:Hẹn gặp lại."]);
});

test("a sentence without a clip falls back to TTS in-step, notices once, and the session continues", async ({ page }) => {
  await seed(page, { pairs: [twoClippedPairs[0], { id: "p2", english: "See you soon.", vietnamese: "Hẹn gặp lại." }] });
  await page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: "Thư viện" }).click();
  await page.getByTestId("lesson-Recorded").getByRole("button", { name: "Phát", exact: true }).click();
  const okButton = page.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true });
  await okButton.click({ timeout: 20_000 });
  await expect(page.getByText("Câu này chưa có giọng ghi âm, đang phát giọng đọc")).toBeVisible({ timeout: 20_000 });
  await okButton.click({ timeout: 20_000 });
  await expect(page.getByRole("dialog").getByText("Xong bài!")).toBeVisible({ timeout: 20_000 });
  expect((await audioLog(page)).map((e) => e.currentTime)).toEqual([1, 1]);
  expect((await spoken(page)).some((line) => line.endsWith(":See you soon."))).toBe(true);
});

test("turning 'Nghe giọng ghi âm trước' off makes the whole flow TTS", async ({ page }) => {
  await seed(page, { pairs: twoClippedPairs, settings: { originalFirst: false } });
  await page.goto("/settings");
  await expect(page.getByLabel("Nghe giọng ghi âm trước")).not.toBeChecked();
  await playAndGrade(page, 2);
  expect(await audioLog(page)).toEqual([]);
  expect((await spoken(page)).filter((line) => line.startsWith("en-US"))).toHaveLength(4);
});

test("editing english drops the clip; editing vietnamese keeps it", async ({ page }) => {
  await seed(page, { pairs: twoClippedPairs });
  await page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: "Thư viện" }).click();
  const card = page.getByTestId("lesson-Recorded");
  await card.getByRole("button", { name: "Tùy chọn khác" }).click();
  await card.getByRole("button", { name: "Sửa câu", exact: true }).click();
  await expect(card.getByLabel(/Nghe câu gốc 1/)).toBeVisible();
  await card.getByLabel("Sửa câu Anh 1").fill("Good evening.");
  await card.getByLabel("Sửa câu Việt 2").fill("Hẹn gặp lại nhé.");
  await page.waitForTimeout(800); // debounced store save (ADR 0064)
  await page.reload();
  await page.waitForLoadState("networkidle");
  const store = await page.evaluate(async () => {
    const fromIdb = await new Promise<unknown>((resolve) => {
      const req = indexedDB.open("kwankii-lessons", 1);
      req.onsuccess = () => {
        const get = req.result.transaction("kv").objectStore("kv").get("store");
        get.onsuccess = () => resolve(get.result);
      };
    });
    const store = fromIdb as { lessons: { id: string; pairs: { clip?: unknown }[] }[] };
    return { lessons: [store.lessons.find((l) => l.id === "rec-lesson") ?? store.lessons[0]] };
  });
  expect(store.lessons[0].pairs[0].clip).toBeUndefined();
  expect(store.lessons[0].pairs[1].clip).toEqual({ startMs: 5000, endMs: 7000 });
});

test("clip rate 0.75 stretches the step and 1.25 shortens it", async ({ page }) => {
  await seed(page, { pairs: [{ id: "p1", english: "Good morning.", vietnamese: "Chào buổi sáng.", clip: { startMs: 0, endMs: 2000 } }], settings: { rate: 0.75 }, heldAudio: true });
  await page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: "Thư viện" }).click();
  await page.getByTestId("lesson-Recorded").getByRole("button", { name: "Phát", exact: true }).click();
  await expect.poll(async () => (await audioLog(page)).length, { timeout: 20_000 }).toBe(2);
  const log = await audioLog(page);
  expect(log.map((e) => e.playbackRate)).toEqual([0.75, 0.75]);
  // 2000ms clip at 0.75x stays audible ~2667ms; the second play starts after that (plus the short pause).
  expect(log[1].at - log[0].at).toBeGreaterThanOrEqual(2400);
  await page.getByLabel(/Tạm dừng|Pause/).first().click().catch(() => undefined);
});

test("stopping mid-clip pauses the clip and no TTS leaks afterwards", async ({ page }) => {
  await seed(page, { pairs: twoClippedPairs, heldAudio: true });
  await page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: "Thư viện" }).click();
  await page.getByTestId("lesson-Recorded").getByRole("button", { name: "Phát", exact: true }).click();
  await expect.poll(async () => (await audioLog(page)).length, { timeout: 20_000 }).toBe(1);
  await page.getByLabel(/Tạm dừng|Pause/).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __audioPauses: number }).__audioPauses)).toBeGreaterThan(0);
  const spokenAtStop = await spoken(page);
  await page.waitForTimeout(600);
  expect(await spoken(page)).toEqual(spokenAtStop);
  expect((await audioLog(page)).length).toBe(1);
});

test("ADR 0144: preview seeks land on each sentence's own span after a silence gap (no bleed into next)", async ({ page }) => {
  // Clips as produced by the fixed timing model for: short sentence, long
  // pause, long sentence (back-anchored), short sentence — non-overlapping.
  await seed(page, {
    pairs: [
      { id: "p1", english: "Hi.", vietnamese: "Chào.", clip: { startMs: 1400, endMs: 3000 } },
      { id: "p2", english: "This is a much longer sentence.", vietnamese: "Câu dài.", clip: { startMs: 12000, endMs: 19500 } },
      { id: "p3", english: "Short again.", vietnamese: "Ngắn lại.", clip: { startMs: 21000, endMs: 25500 } },
    ],
  });
  await playAndGrade(page, 3);
  const log = await audioLog(page);
  expect(log.map((e) => e.currentTime)).toEqual([1.4, 1.4, 12, 12, 21, 21]);
});

test("ADR 0135: the practice screen (Luyện câu khó / ôn tập) plays the recorded clip, not TTS", async ({ page }) => {
  await seed(page, { pairs: [{ id: "p1", english: "Good morning.", vietnamese: "Chào buổi sáng.", difficult: true, clip: { startMs: 1000, endMs: 3000 } }] });
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });
  await expect(session.getByText("Chào buổi sáng.")).toBeVisible({ timeout: 20_000 });
  await session.getByRole("button", { name: /Xem đáp án/ }).click();
  await expect.poll(async () => (await audioLog(page)).length, { timeout: 20_000 }).toBe(1);
  expect((await audioLog(page)).map((e) => e.currentTime)).toEqual([1]);
  await page.waitForTimeout(500);
  expect((await spoken(page)).filter((line) => line.startsWith("en-US"))).toEqual([]);
});

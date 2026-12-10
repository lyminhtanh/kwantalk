import { expect, Page, test } from "@playwright/test";

const CLOUD_KEY = "kwankii.cloudvoice.v1";
const APP_KEY = "k".repeat(40);
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };

type Seen = { auth: string; body: { question: string; passages: { id: string; title: string; text: string }[] } }[];

/** The learner's Worker. `reply` decides what /ai/guide answers; it gets the passages that were sent. */
async function fakeWorker(page: Page, reply: (ids: string[]) => { status: number; body: unknown } | "down") {
  const seen: Seen = [];
  await page.route("https://me.workers.dev/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (new URL(request.url()).pathname !== "/ai/guide") return route.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify({ ok: true, features: ["tts", "ai-review", "ai-guide"] }) });
    const body = JSON.parse(request.postData() ?? "{}");
    seen.push({ auth: request.headers()["authorization"] ?? "", body });
    const answer = reply(body.passages.map((passage: { id: string }) => passage.id));
    if (answer === "down") return route.abort();
    return route.fulfill({ status: answer.status, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify(answer.body) });
  });
  return seen;
}

async function stubNoRecognition(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
  });
}

async function openAssistant(page: Page) {
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
}

async function open(page: Page, config: { enabled: boolean } | null = { enabled: true }) {
  if (config) await page.addInitScript(({ key, enabled, appKey }) => localStorage.setItem(key, JSON.stringify({ enabled, url: "https://me.workers.dev", key: appKey, storeClips: true })), { key: CLOUD_KEY, enabled: config.enabled, appKey: APP_KEY });
  await stubNoRecognition(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await openAssistant(page);
}
const ask = async (page: Page, text: string) => {
  const box = page.getByLabel("Câu hỏi cho trợ lý");
  // The assistant ignores a send while the previous answer is still thinking; retry until the box clears.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await box.fill(text);
    await page.getByRole("button", { name: "Hỏi", exact: true }).click();
    if ((await box.inputValue().catch(() => text)) === "") return;
    await page.waitForTimeout(250);
  }
  throw new Error(`guide did not accept question: ${text}`);
};
const answerBox = (page: Page) => page.getByTestId("guide-ai-answer");

test("assistant launcher shows the logo with a visible Trợ lý label (ADR 0096)", async ({ page }) => {
  await stubNoRecognition(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const launcher = page.getByRole("button", { name: "Mở trợ lý hướng dẫn" });
  await expect(launcher.locator("svg")).toBeVisible();
  // PO S21: icon-only circle left new users guessing what it was; the label is
  // visible text now, and the tap target stays at least 48px tall.
  await expect(launcher.locator(".guide-fab-label")).toHaveText("Trợ lý");
  const box = await launcher.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(48);
  await launcher.click();
  await expect(page.getByRole("dialog", { name: "Trợ lý hướng dẫn" })).toBeVisible();
});

test("every sent question shows the thinking face first, even with no AI worker", async ({ page }) => {
  await open(page, null);
  const box = page.getByLabel("Câu hỏi cho trợ lý");
  await box.fill("Làm sao chuyển bài sang máy khác?");
  await box.press("Enter");
  await expect(page.getByText("Đang nghĩ…")).toBeVisible();
  await expect(page.getByTestId("guide-backup")).toBeVisible();
});

test("the thinking face still shows under reduced motion, static but held", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, null);
  const box = page.getByLabel("Câu hỏi cho trợ lý");
  await box.fill("Làm sao chuyển bài sang máy khác?");
  await box.press("Enter");
  await expect(page.getByText("Đang nghĩ…")).toBeVisible();
  await expect(page.getByTestId("guide-backup")).toBeVisible();
});

test("a long guide answer lands with its top at the top of the chat, not its bottom", async ({ page }) => {
  await open(page, null);
  const box = page.getByLabel("Câu hỏi cho trợ lý");
  await box.fill("Cài giọng đám mây miễn phí");
  await box.press("Enter");
  await expect(page.getByTestId("guide-cloud-voice")).toBeVisible();
  await expect.poll(async () => page.evaluate(() => {
    const list = document.querySelector(".guide-list");
    const bubbles = document.querySelectorAll("[data-message-id]");
    const el = bubbles[bubbles.length - 1];
    if (!list || !el) return false;
    const offset = el.getBoundingClientRect().top - list.getBoundingClientRect().top;
    return offset >= -2 && offset < 60;
  })).toBe(true);
});

test("with AI on, a short grounded answer appears above the guide cards, which stay", async ({ page }) => {
  const seen = await fakeWorker(page, (ids) => ({ status: 200, body: { answer: "Trên máy cũ, bấm Xuất bài và tiến độ rồi nhập file ở máy mới.", used: [ids[0]] } }));
  await open(page);
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(answerBox(page)).toContainText("bấm Xuất bài và tiến độ");
  await expect(answerBox(page)).toContainText("AI tóm tắt từ:");
  await expect(page.getByTestId("guide-backup")).toBeVisible();

  expect(seen).toHaveLength(1);
  expect(seen[0].auth).toBe(`Bearer ${APP_KEY}`);
  expect(seen[0].body.question).toBe("Làm sao chuyển bài sang máy khác?");
  expect(seen[0].body.passages.length).toBeGreaterThan(0);
  expect(seen[0].body.passages.length).toBeLessThanOrEqual(3);
  expect(seen[0].body.passages.every((passage) => /^[a-z0-9-]+#\d+$/.test(passage.id) && passage.text.length > 0)).toBe(true);
});

test("an answer that names a passage that was never sent is thrown away, and the failure names itself with a retry", async ({ page }) => {
  const seen = await fakeWorker(page, () => ({ status: 200, body: { answer: "Hãy tải app này về.", used: ["made-up#9"] } }));
  await open(page);
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(page.getByTestId("guide-backup")).toBeVisible();
  await expect.poll(() => seen.length).toBe(1);
  await expect(answerBox(page)).toHaveCount(0);
  await expect(page.getByText("Đang nhờ AI")).toHaveCount(0);
  await expect(page.getByText(/AI tóm tắt lỗi/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Thử lại", exact: true })).toBeVisible();
});

test("a used-up quota, a Worker that is down, an empty answer and a too long answer all leave only the cards", async ({ page }) => {
  let mode = "quota";
  const seen = await fakeWorker(page, (ids) => {
    if (mode === "quota") return { status: 429, body: { error: "quota_exhausted" } };
    if (mode === "down") return "down";
    if (mode === "empty") return { status: 200, body: { answer: "", used: [] } };
    return { status: 200, body: { answer: "x".repeat(700), used: [ids[0]] } };
  });
  await open(page);
  for (const next of ["quota", "down", "empty", "long"]) {
    mode = next;
    const before = seen.length;
    await ask(page, "Làm sao chuyển bài sang máy khác?");
    await expect.poll(() => seen.length).toBe(before + 1);
    await expect(page.getByText("Đang nhờ AI")).toHaveCount(0);
  }
  await expect(answerBox(page)).toHaveCount(0);
  await expect(page.getByTestId("guide-backup")).toHaveCount(4);
});

test("nothing is sent when cloud voice is off", async ({ page }) => {
  const seen = await fakeWorker(page, () => ({ status: 200, body: { answer: "x", used: [] } }));
  await open(page, { enabled: false });
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(page.getByTestId("guide-backup")).toBeVisible();
  await expect(page.getByText("Đang nhờ AI")).toHaveCount(0);
  expect(seen).toEqual([]);
});

test("nothing is sent when no Worker is saved", async ({ page }) => {
  const seen = await fakeWorker(page, () => ({ status: 200, body: { answer: "x", used: [] } }));
  await open(page, null);
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(page.getByTestId("guide-backup")).toBeVisible();
  expect(seen).toEqual([]);
});

/** Counts oscillator starts so a test can hear whether the reply chime played, without making noise. */
async function stubAudio(page: Page) {
  await page.addInitScript(() => {
    const counts = { starts: 0 };
    (window as unknown as Record<string, unknown>).__chimeStarts = counts;
    class FakeAudioContext {
      currentTime = 0;
      destination = {};
      resume() { return Promise.resolve(); }
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => ({ connect: () => {} }) }; }
      createOscillator() { return { type: "", frequency: { value: 0 }, connect: () => ({ connect: () => {} }), start: () => { counts.starts += 1; }, stop: () => {} }; }
    }
    (window as unknown as Record<string, unknown>).AudioContext = FakeAudioContext;
  });
}
const chimeStarts = (page: Page) => page.evaluate(() => (window as unknown as { __chimeStarts: { starts: number } }).__chimeStarts.starts);

test("several matches show titles only, a title tap opens that page in full, and the fixed chips leave", async ({ page }) => {
  await open(page, null);
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  const backup = page.getByTestId("guide-backup");
  await expect(backup).toHaveText("Sao lưu và chuyển bài sang máy khác");
  await expect(page.getByText("Mình tìm thấy mấy hướng dẫn này. Bấm một tựa để xem:")).toBeVisible();
  await expect(page.getByTestId("guide-cloud-voice")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tìm bài cộng đồng" })).toHaveCount(0);
  await expect(page.getByText(/Chủ đề hướng dẫn/)).toHaveCount(0);

  await backup.click();
  await expect(page.getByTestId("guide-backup").last()).toContainText("Bản sao bài học của bạn để giữ riêng (sao lưu)");
});

test("related pages appear as follow-up chips under a single-match answer", async ({ page }) => {
  await open(page, null);
  await ask(page, "Cài giọng đám mây miễn phí");
  await expect(page.getByTestId("guide-cloud-voice")).toBeVisible();
  const chip = page.getByRole("button", { name: "Nhờ AI kiểm tra và sửa câu đã dán", exact: true });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page.getByTestId("guide-ai-review")).toBeVisible();
});

test("the thinking face shows while AI writes, a failure offers a retry, and the retry can succeed", async ({ page }) => {
  let good = false;
  await fakeWorker(page, (ids) => good
    ? { status: 200, body: { answer: "Trên máy cũ, bấm Xuất bài và tiến độ rồi nhập file ở máy mới.", used: [ids[0]] } }
    : { status: 429, body: { error: "quota_exhausted" } });
  await open(page);
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(page.getByText("Đang nhờ AI viết gọn từ hướng dẫn…")).toBeVisible();
  await expect(page.getByText(/AI tóm tắt lỗi/)).toBeVisible();

  good = true;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(answerBox(page).last()).toContainText("bấm Xuất bài và tiến độ");
  await expect(answerBox(page).last()).toContainText("AI tóm tắt từ:");
});

test("the reply chime plays by default, the speaker toggle persists, and off stays silent", async ({ page }) => {
  await stubAudio(page);
  await fakeWorker(page, (ids) => ({ status: 200, body: { answer: "Trên máy cũ, bấm Xuất bài và tiến độ rồi nhập file ở máy mới.", used: [ids[0]] } }));
  await open(page);
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(answerBox(page)).toContainText("AI tóm tắt từ:");
  const heard = await chimeStarts(page);
  expect(heard).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Tắt âm thanh trả lời" }).click();
  await expect(page.getByRole("button", { name: "Bật âm thanh trả lời" })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("kwankii.guide-sound.v1"))).toBe("0");

  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(page.getByText("Đang nhờ AI")).toHaveCount(0);
  await expect.poll(() => chimeStarts(page)).toBe(heard);
});

test("the question box is a growing textarea: Enter sends, Shift+Enter makes a new line", async ({ page }) => {
  await open(page, null);
  const box = page.getByLabel("Câu hỏi cho trợ lý");
  expect(await box.evaluate((element) => element.tagName)).toBe("TEXTAREA");
  await expect(page.getByRole("button", { name: "Hỏi", exact: true })).toContainText("Gửi");
  await expect(page.getByRole("button", { name: "Hỏi", exact: true })).toBeDisabled();

  await box.fill("Làm sao chuyển bài sang máy khác?");
  await box.press("Enter");
  await expect(page.getByTestId("guide-backup").first()).toBeVisible();

  await box.fill("dòng một");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("dòng hai");
  expect(await box.inputValue()).toContain("\n");
});

test("a question the guide cannot answer never reaches the model", async ({ page }) => {
  const seen = await fakeWorker(page, () => ({ status: 200, body: { answer: "x", used: [] } }));
  await open(page);
  await ask(page, "xyzzy plugh");
  await expect(page.getByText(/chưa có hướng dẫn cho câu này/)).toBeVisible({ timeout: 15_000 });
  expect(seen).toEqual([]);
});

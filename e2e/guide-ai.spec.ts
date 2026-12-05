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
  const box = page.locator("details.advanced");
  if (!(await box.evaluate((el) => (el as HTMLDetailsElement).open))) await box.locator("summary").click();
  await page.getByRole("button", { name: "Hỏi trợ lý", exact: true }).click();
}

async function open(page: Page, config: { enabled: boolean } | null = { enabled: true }) {
  if (config) await page.addInitScript(({ key, enabled, appKey }) => localStorage.setItem(key, JSON.stringify({ enabled, url: "https://me.workers.dev", key: appKey, storeClips: true })), { key: CLOUD_KEY, enabled: config.enabled, appKey: APP_KEY });
  await stubNoRecognition(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAssistant(page);
}
const ask = async (page: Page, text: string) => {
  await page.getByLabel("Câu hỏi cho trợ lý").fill(text);
  await page.getByRole("button", { name: "Hỏi", exact: true }).click();
};
const answerBox = (page: Page) => page.getByTestId("guide-ai-answer");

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

test("an answer that names a passage that was never sent is thrown away, with no error shown", async ({ page }) => {
  const seen = await fakeWorker(page, () => ({ status: 200, body: { answer: "Hãy tải app này về.", used: ["made-up#9"] } }));
  await open(page);
  await ask(page, "Làm sao chuyển bài sang máy khác?");
  await expect(page.getByTestId("guide-backup")).toBeVisible();
  await expect.poll(() => seen.length).toBe(1);
  await expect(answerBox(page)).toHaveCount(0);
  await expect(page.getByText("Đang nhờ AI")).toHaveCount(0);
  await expect(page.getByText(/lỗi/i)).toHaveCount(0);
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

test("a question the guide cannot answer never reaches the model", async ({ page }) => {
  const seen = await fakeWorker(page, () => ({ status: 200, body: { answer: "x", used: [] } }));
  await open(page);
  await ask(page, "xyzzy plugh");
  await expect(page.getByText(/chưa có hướng dẫn cho câu này/)).toBeVisible();
  expect(seen).toEqual([]);
});

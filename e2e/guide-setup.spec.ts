import { expect, Locator, Page, test } from "@playwright/test";

const CLOUD_KEY = "kwankii.cloudvoice.v1";
const SETUP_KEY = "kwankii:guide-flow:setup";

type Health = { status?: number; features?: string[] };

/** A fake learner Worker: answers /health from `health`, with the CORS headers a real Worker sends. */
async function fakeWorker(page: Page, host: string, health: Health | "down", calls: string[] = []) {
  await page.route(`https://${host}/**`, async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    calls.push(`${request.method()} ${new URL(request.url()).pathname} ${request.headers()["authorization"] ?? ""}`);
    if (health === "down") return route.abort();
    return route.fulfill({ status: health.status ?? 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ ok: true, version: 2, features: health.features ?? ["tts", "ai-review", "public"] }) });
  });
}

/** Lets the health check give up fast, so a Worker that never answers does not hold the test for two minutes. */
async function quickRetries(page: Page) {
  await page.addInitScript(() => { (window as unknown as { __GUIDE_HEALTH_RETRY__: object }).__GUIDE_HEALTH_RETRY__ = { attempts: 2, delayMs: 10, timeoutMs: 500 }; });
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

async function openChat(page: Page) {
  await stubNoRecognition(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAssistant(page);
}

const card = (page: Page) => page.getByTestId("setup-card");
const press = (page: Page, name: string) => card(page).getByRole("button", { name }).click();
const say = async (page: Page, text: string) => {
  await page.getByLabel("Câu hỏi cho trợ lý").fill(text);
  await page.getByRole("button", { name: "Hỏi", exact: true }).click();
};
const cloudConfig = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null") as { enabled: boolean; url: string; key: string } | null, CLOUD_KEY);

/** Walks from the first card to the address step with all three features. */
async function toAddressStep(page: Page, features: string[] = ["Giọng đám mây", "AI kiểm tra câu", "Đăng bài cho người khác"]) {
  await page.getByRole("button", { name: "Cài Cloudflare từng bước" }).click();
  await expect(card(page)).toHaveAttribute("data-step", "features");
  for (const label of ["Giọng đám mây", "AI kiểm tra câu", "Đăng bài cho người khác"]) {
    const box = card(page).getByLabel(label);
    if ((await box.isChecked()) !== features.includes(label)) await box.click();
  }
  await press(page, "Tiếp tục");
  for (const next of ["Đã sao chép, tiếp tục", "Đã deploy, tiếp tục", "Đã thêm, tiếp tục", "Đã gắn xong, tiếp tục"]) await press(page, next);
  await expect(card(page)).toHaveAttribute("data-step", "url");
}

const addressField = (page: Page): Locator => card(page).getByLabel("Địa chỉ Worker");

test("the Cloudflare flow makes a key on this device, checks the Worker and saves its address", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const calls: string[] = [];
  await fakeWorker(page, "kwankii-test.workers.dev", {}, calls);
  await openChat(page);

  // Nothing about the flow is downloaded until it starts.
  const flowChunks: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js") && (await response.text().catch(() => "")).includes("StateGraph")) flowChunks.push(response.url());
  });
  expect(flowChunks).toEqual([]);
  expect(await cloudConfig(page)).toBeNull();

  await page.getByRole("button", { name: "Cài Cloudflare từng bước" }).click();
  await expect(card(page)).toHaveAttribute("data-step", "features");
  expect(flowChunks.length).toBeGreaterThan(0);
  await card(page).getByLabel("Đăng bài cho người khác").check();
  await press(page, "Tiếp tục");

  await expect(card(page)).toHaveAttribute("data-step", "key");
  const shown = (await card(page).getByTestId("setup-key").textContent()) ?? "";
  expect(shown.length).toBeGreaterThanOrEqual(40);
  expect((await cloudConfig(page))?.key).toBe(shown);
  await press(page, "Sao chép key");
  await expect(card(page).getByText("Đã sao chép.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
  await press(page, "Đã sao chép, tiếp tục");

  await expect(card(page)).toHaveAttribute("data-step", "cloudflare");
  await press(page, "Sao chép mã Worker");
  await expect(card(page).getByText(/đã kiểm tra SHA-256/)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("const VERSION = 4;");
  await press(page, "Đã deploy, tiếp tục");

  await expect(card(page)).toHaveAttribute("data-step", "secret");
  await press(page, "Đã thêm, tiếp tục");
  await expect(card(page)).toHaveAttribute("data-step", "bindings");
  await expect(card(page)).toContainText("Workers AI");
  await expect(card(page)).toContainText("LESSONS");
  await press(page, "Đã gắn xong, tiếp tục");

  await addressField(page).fill("nope");
  await press(page, "Kiểm tra");
  await expect(card(page).getByRole("alert")).toContainText("workers.dev");
  expect(calls).toEqual([]);

  await addressField(page).fill("https://kwankii-test.workers.dev/");
  await press(page, "Kiểm tra");
  await expect(card(page)).toHaveAttribute("data-step", "done");
  await expect(card(page)).toContainText("Giọng đám mây, Đăng bài cho người khác");
  expect(calls).toEqual([`GET /health Bearer ${shown}`]);
  expect(await cloudConfig(page)).toMatchObject({ url: "https://kwankii-test.workers.dev", key: shown, enabled: true });
});

test("publishing alone does not turn the cloud voice on", async ({ page }) => {
  await fakeWorker(page, "only-publish.workers.dev", { features: ["public"] });
  await openChat(page);
  await toAddressStep(page, ["Đăng bài cho người khác"]);
  await expect(card(page)).not.toContainText("Workers AI");
  await addressField(page).fill("https://only-publish.workers.dev");
  await press(page, "Kiểm tra");
  await expect(card(page)).toHaveAttribute("data-step", "done");
  expect(await cloudConfig(page)).toMatchObject({ url: "https://only-publish.workers.dev", enabled: false });
});

test("a Worker that refuses, lacks a feature or does not answer gets a message that names the cause, and nothing is saved", async ({ page }) => {
  await quickRetries(page);
  await fakeWorker(page, "wrong-key.workers.dev", { status: 401 });
  await fakeWorker(page, "wrong-site.workers.dev", { status: 403 });
  await fakeWorker(page, "no-kv.workers.dev", { features: ["tts", "ai-review"] });
  await fakeWorker(page, "asleep.workers.dev", "down");
  await openChat(page);
  await toAddressStep(page);

  const tryAddress = async (address: string, expected: RegExp) => {
    await addressField(page).fill(address);
    await press(page, "Kiểm tra");
    await expect(card(page)).toHaveAttribute("data-step", "failed");
    await expect(card(page).getByRole("alert")).toContainText(expected);
    expect((await cloudConfig(page))?.url).toBe("");
  };
  await tryAddress("https://wrong-key.workers.dev", /APP_KEY/);
  await tryAddress("https://wrong-site.workers.dev", /ALLOWED_ORIGINS/);
  await tryAddress("https://no-kv.workers.dev", /KV/);
  await tryAddress("https://asleep.workers.dev", /chưa trả lời/);
  await press(page, "Quay lại");
  await expect(card(page)).toHaveAttribute("data-step", "url");
});

test("typing works too: a step-by-step request starts the flow, an address is checked, back and cancel are understood", async ({ page }) => {
  await fakeWorker(page, "typed.workers.dev", {});
  await openChat(page);

  await say(page, "cài giọng cloudflare từng bước");
  await expect(card(page)).toHaveAttribute("data-step", "features");
  await press(page, "Tiếp tục");
  await expect(card(page)).toHaveAttribute("data-step", "key");
  await say(page, "quay lại");
  await expect(card(page)).toHaveAttribute("data-step", "features");
  await say(page, "trợ giúp");
  await expect(page.getByText(/gõ: “hủy”/)).toBeVisible();
  await press(page, "Tiếp tục");
  for (const next of ["Đã sao chép, tiếp tục", "Đã deploy, tiếp tục", "Đã thêm, tiếp tục", "Đã gắn xong, tiếp tục"]) await press(page, next);

  await say(page, "https://typed.workers.dev");
  await expect(card(page)).toHaveAttribute("data-step", "done");
  await say(page, "hủy");
  await expect(card(page)).toHaveCount(0);
  expect((await cloudConfig(page))?.url).toBe("https://typed.workers.dev");
});

test("a plain question still gets the guide page, with an offer to do it step by step", async ({ page }) => {
  await openChat(page);
  await say(page, "cài giọng đám mây");
  await expect(page.getByTestId("guide-cloud-voice")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Cài từng bước cùng mình" }).click();
  await expect(card(page)).toHaveAttribute("data-step", "features");
});

test("the place in the flow survives a reload, and an unreadable saved place starts over with a note", async ({ page }) => {
  await openChat(page);
  await toAddressStep(page, ["Giọng đám mây"]);
  const key = (await cloudConfig(page))?.key;
  await page.reload();
  await openAssistant(page);
  await expect(card(page)).toHaveAttribute("data-step", "url");
  expect((await cloudConfig(page))?.key).toBe(key);

  await page.evaluate((saved) => localStorage.setItem(saved, JSON.stringify({ v: 99, step: "url" })), SETUP_KEY);
  await page.reload();
  await openAssistant(page);
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByText(/quay về đầu/)).toBeVisible();
  expect((await cloudConfig(page))?.key).toBe(key);
});

test("the setup chip is gone once a Worker is saved", async ({ page }) => {
  await page.addInitScript((storageKey) => localStorage.setItem(storageKey, JSON.stringify({ enabled: true, url: "https://done.workers.dev", key: "k".repeat(40), storeClips: true })), CLOUD_KEY);
  await openChat(page);
  await expect(page.getByRole("button", { name: "Cài Cloudflare từng bước" })).toHaveCount(0);
});

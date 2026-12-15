import { expect, Page, test } from "@playwright/test";

const LESSONS_KEY = "pimsleur.custom-lessons.v1";
// Lessons live in IndexedDB since ADR 0021; read that store (legacy localStorage is a fallback).
async function readLessonStore(page: Page): Promise<{ lessons: Record<string, unknown>[] }> {
  return page.evaluate(async () => {
    const fromIdb = await new Promise<unknown>((resolve) => {
      const req = indexedDB.open("kwankii-lessons", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => {
        const get = req.result.transaction("kv").objectStore("kv").get("store");
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => resolve(undefined);
      };
      req.onerror = () => resolve(undefined);
    });
    if (fromIdb !== undefined) return fromIdb as { lessons: Record<string, unknown>[] };
    return JSON.parse(localStorage.getItem("pimsleur.custom-lessons.v1") ?? "{}") as { lessons: Record<string, unknown>[] };
  });
}

async function putLessonStore(page: Page, store: unknown) {
  await page.evaluate(async (value) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("kwankii-lessons", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => {
        const put = req.result.transaction("kv", "readwrite").objectStore("kv").put(value, "store");
        put.onsuccess = () => resolve();
        put.onerror = () => reject(put.error);
      };
      req.onerror = () => reject(req.error);
    });
    localStorage.removeItem("pimsleur.custom-lessons.v1");
  }, store);
}

const CLOUD_KEY = "kwankii.cloudvoice.v1";
const DIRECTORY = "https://directory.test";
const APP_KEY = "k".repeat(40);
const LESSON_ID = "0b1c2d3e-aaaa-bbbb-cccc-000000000001";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS" };

type Call = { method: string; path: string; auth: string; body: unknown };

/** The learner's own Worker: health, publish and unpublish. `features` is what /health reports. */
async function fakeOwnWorker(page: Page, features = ["tts", "ai-review", "public"]) {
  const calls: Call[] = [];
  await page.route("https://me.workers.dev/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(request.url()).pathname;
    if (path === "/health") return route.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify({ ok: true, version: 2, features }) });
    calls.push({ method: request.method(), path, auth: request.headers()["authorization"] ?? "", body: request.postData() ? JSON.parse(request.postData()!) : null });
    return route.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify({ ok: true, count: 1 }) });
  });
  return calls;
}

const entry = (n: number) => ({
  key: `alice.workers.dev/lesson-000${n}`,
  title: `Lesson ${n} nhà hàng`,
  level: n === 1 ? "beginner" : "intermediate",
  topic: "food",
  sentence_count: 2,
  author: "Alice",
  date_published: "2026-12-0" + n,
  lesson_url: `https://alice.workers.dev/public/lessons/lesson-000${n}`,
  feed_url: "https://alice.workers.dev/public/feed",
});
const ENTRIES = [1, 2, 3, 4, 5, 6].map(entry);

/** The Directory: search with paging, register, report and about. `registerFailures` fails that many next /register calls with a 500. */
async function fakeDirectory(page: Page, opts: { down?: boolean; registerFailures?: number } = {}) {
  const seen = { searches: [] as string[], registered: [] as unknown[], reports: [] as unknown[], registerAttempts: 0 };
  await page.route(`${DIRECTORY}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (opts.down) return route.abort();
    const url = new URL(request.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (url.pathname === "/search") {
      seen.searches.push(url.search);
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const level = url.searchParams.get("level") ?? "";
      const matching = ENTRIES.filter((item) => (!q || item.title.toLowerCase().includes(q)) && (!level || item.level === level));
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 20);
      return json({ items: matching.slice(offset, offset + limit), total: matching.length });
    }
    if (url.pathname === "/register") {
      seen.registerAttempts += 1;
      if ((opts.registerFailures ?? 0) > 0) { opts.registerFailures = (opts.registerFailures ?? 0) - 1; return json({ error: "internal" }, 500); }
      seen.registered.push(JSON.parse(request.postData() ?? "{}").feed);
      return json({ ok: true, count: 1, dropped: 0 });
    }
    if (url.pathname === "/report") { seen.reports.push(JSON.parse(request.postData() ?? "{}")); return json({ ok: true, hidden: false }); }
    if (url.pathname === "/about") return json({ protocol: "v1", name: "Kwankii Directory", contact: "owner@example.com" });
    return json({ error: "not_found" }, 404);
  });
  return seen;
}

/** A publisher's Worker that serves one full lesson. */
async function fakePublisher(page: Page) {
  const asked: string[] = [];
  await page.route("https://alice.workers.dev/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    asked.push(path);
    const id = path.split("/").pop() ?? "";
    const n = Number(id.slice(-1));
    return route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
      body: JSON.stringify({ id, title: `Lesson ${n} nhà hàng`, language: "en", _kwankii: { level: "beginner", topic: "food", sentence_count: 2, sentences: [{ en: `Table ${n}, please.`, vi: `Cho tôi bàn ${n}.` }, { en: "The menu, please.", vi: "Cho tôi thực đơn." }] } }),
    });
  });
  return asked;
}

async function seed(page: Page, opts: { worker?: boolean; directory?: boolean; lessons?: boolean } = {}) {
  await page.addInitScript(({ worker, directory, lessons, ids }) => {
    if (localStorage.getItem("__seeded")) return;
    localStorage.setItem("__seeded", "1");
    if (worker) localStorage.setItem(ids.cloud, JSON.stringify({ enabled: true, url: "https://me.workers.dev", key: ids.key, storeClips: true }));
    if (directory) localStorage.setItem("kwankii.directory.url", ids.directory);
    if (lessons) {
      const pair = (n: number) => ({ id: `p${n}`, english: `Sentence ${n}.`, vietnamese: `Câu ${n}.`, difficult: false });
      localStorage.setItem(ids.lessons, JSON.stringify({
        version: 1,
        lessons: [
          { id: ids.lessonId, title: "At the restaurant", createdAt: "2026-12-01T00:00:00.000Z", pairs: [pair(1), pair(2), pair(3)], currentIndex: 0, completed: false },
          { id: "short", title: "Old id lesson", createdAt: "2026-12-01T00:00:00.000Z", pairs: [pair(1)], currentIndex: 0, completed: false },
        ],
      }));
    }
  }, { worker: opts.worker ?? true, directory: opts.directory ?? true, lessons: opts.lessons ?? true, ids: { cloud: CLOUD_KEY, key: APP_KEY, directory: DIRECTORY, lessons: LESSONS_KEY, lessonId: LESSON_ID } });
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

async function openChat(page: Page) {
  await stubNoRecognition(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await openAssistant(page);
}

const card = (page: Page) => page.getByTestId("community-card");
const say = async (page: Page, text: string) => {
  await page.getByLabel("Câu hỏi cho trợ lý").fill(text);
  await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
};
const storedLessons = async (page: Page) => ((await readLessonStore(page)).lessons ?? []) as unknown as { id: string; title: string; published?: { at: string }; source?: { feed: string; item: string }; pairs: { english: string; vietnamese: string }[] }[];

test("publishing needs the tick, sends the lesson to the learner's own Worker, tells the Directory, and unpublishing reverses it", async ({ page }) => {
  const worker = await fakeOwnWorker(page);
  const directory = await fakeDirectory(page);
  await seed(page);
  await openChat(page);

  await page.getByRole("button", { name: "Đăng bài", exact: true }).click();
  await expect(card(page)).toHaveAttribute("data-step", "pick");
  await expect(card(page)).toContainText("At the restaurant (3 câu)");
  await expect(card(page)).not.toContainText("Old id lesson");
  await expect(card(page)).toContainText("1 bài chưa đủ điều kiện");
  await card(page).getByRole("button", { name: "At the restaurant (3 câu)" }).click();

  await expect(card(page)).toHaveAttribute("data-step", "confirm");
  await expect(card(page)).toContainText("Không đăng bản ghi âm");
  const publish = card(page).getByRole("button", { name: "Đăng", exact: true });
  await expect(publish).toBeDisabled();
  await card(page).getByLabel("Cấp độ").selectOption("beginner");
  await card(page).getByLabel("Chủ đề").fill("nhà hàng");
  await card(page).getByLabel("Tên hiển thị").fill("Alice");
  await card(page).getByLabel("Tôi có quyền chia sẻ nội dung này").check();
  expect(worker.filter((call) => call.method === "PUT")).toEqual([]);
  await publish.click();

  await expect(card(page)).toHaveAttribute("data-step", "done");
  await expect(card(page)).toContainText("Đã đăng “At the restaurant”");
  const put = worker.filter((call) => call.method === "PUT");
  expect(put).toHaveLength(1);
  expect(put[0].path).toBe(`/public/lessons/${LESSON_ID}`);
  expect(put[0].auth).toBe(`Bearer ${APP_KEY}`);
  expect(put[0].body).toEqual({
    title: "At the restaurant", language: "en", level: "beginner", topic: "nhà hàng", displayName: "Alice", rights: true,
    sentences: [1, 2, 3].map((n) => ({ en: `Sentence ${n}.`, vi: `Câu ${n}.` })),
  });
  expect(directory.registered).toEqual(["https://me.workers.dev/public/feed"]);
  await expect.poll(async () => (await storedLessons(page)).find((lesson) => lesson.id === LESSON_ID)?.published?.at).toBeTruthy();

  await card(page).getByRole("button", { name: "Đóng" }).click();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Việc khác" }).click();
  await page.getByRole("button", { name: "Gỡ bài đã đăng" }).click();
  await card(page).getByRole("button", { name: "At the restaurant" }).click();
  await expect(card(page)).toContainText("Người đã thêm bài này giữ bản của họ");
  await card(page).getByRole("button", { name: "Gỡ bài", exact: true }).click();
  await expect(card(page)).toContainText("Bản đã có trên máy người khác vẫn còn");
  expect(worker.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([`/public/lessons/${LESSON_ID}`]);
  expect(directory.registered).toHaveLength(2);
  await page.waitForTimeout(600); // ADR 0064: debounced write must land before the negative assert
  expect((await storedLessons(page)).find((lesson) => lesson.id === LESSON_ID)?.published).toBeUndefined();
});

test("publishing says what is missing and offers the Cloudflare setup instead of failing", async ({ page }) => {
  await seed(page, { worker: false });
  await openChat(page);
  await say(page, "đăng bài");
  await expect(card(page)).toHaveAttribute("data-step", "blocked");
  await expect(card(page).getByRole("alert")).toContainText("cài cloudflare từng bước");
  await card(page).getByRole("button", { name: "Cài Cloudflare từng bước" }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId("setup-card")).toHaveAttribute("data-step", "method");
});

test("a Worker without KV is told so, and nothing is sent", async ({ page }) => {
  const worker = await fakeOwnWorker(page, ["tts", "ai-review"]);
  await seed(page);
  await openChat(page);
  await expect(page.getByRole("button", { name: "Đăng bài", exact: true })).toHaveCount(0);
  await say(page, "đăng bài");
  await expect(card(page).getByRole("alert")).toContainText("LESSONS");
  expect(worker).toEqual([]);
});

test("searching by typing finds lessons, imports one as an ordinary lesson after a one-time notice, and never twice", async ({ page }) => {
  const directory = await fakeDirectory(page);
  const asked = await fakePublisher(page);
  await seed(page, { worker: false });
  await openChat(page);

  const flowChunks: string[] = [];
  page.on("response", async (response) => {
    if (response.url().endsWith(".js") && (await response.text().catch(() => "")).includes("StateGraph")) flowChunks.push(response.url());
  });
  expect(flowChunks).toEqual([]);

  await say(page, "tìm bài về nhà hàng, dễ");
  await expect(card(page)).toHaveAttribute("data-step", "results");
  expect(flowChunks.length).toBeGreaterThan(0);
  const search = new URLSearchParams(directory.searches[0]);
  expect([search.get("q"), search.get("level"), search.get("limit"), search.get("offset")]).toEqual(["nhà hàng", "beginner", "5", "0"]);
  await expect(card(page)).toContainText("Từ khóa bạn tìm được gửi tới Directory");
  const entries = page.getByTestId("community-entry");
  await expect(entries).toHaveCount(1);

  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  // The fixed action chips hide once the chat has messages (ADR 0026); typing the trigger does the same job.
  await say(page, "tìm bài");
  await expect(entries).toHaveCount(5);
  await expect(card(page).getByRole("button", { name: "Xem thêm" })).toBeVisible();
  expect(asked).toEqual([]);

  await entries.nth(0).getByRole("button", { name: "Thêm vào thư viện" }).click();
  await expect(entries.nth(0)).toContainText("có thể thấy địa chỉ IP của bạn");
  expect(asked).toEqual([]);
  await entries.nth(0).getByRole("button", { name: "Đã hiểu, thêm bài" }).click();
  await expect(card(page)).toContainText("Đã thêm “Lesson 1 nhà hàng” vào Thư viện");
  expect(asked).toEqual(["/public/lessons/lesson-0001"]);
  await expect(entries.nth(0).getByRole("button", { name: "Đã có trong Thư viện" })).toBeDisabled();

  await entries.nth(1).getByRole("button", { name: "Thêm vào thư viện" }).click();
  await expect(card(page)).toContainText("Đã thêm “Lesson 2 nhà hàng”");
  await expect(card(page)).not.toContainText("có thể thấy địa chỉ IP của bạn");

  await expect.poll(async () => (await storedLessons(page)).find((lesson) => lesson.title === "Lesson 1 nhà hàng")?.source?.item).toBe("lesson-0001");
  const lessons = await storedLessons(page);
  const first = lessons.find((lesson) => lesson.title === "Lesson 1 nhà hàng");
  expect(first?.source).toEqual({ feed: "community:alice.workers.dev", item: "lesson-0001" });
  expect(first?.pairs.map((pair) => [pair.english, pair.vietnamese])).toEqual([["Table 1, please.", "Cho tôi bàn 1."], ["The menu, please.", "Cho tôi thực đơn."]]);

  await card(page).getByRole("button", { name: "Xem thêm" }).click();
  await expect(entries).toHaveCount(6);
  await expect(card(page).getByRole("button", { name: "Xem thêm" })).toHaveCount(0);

  // Deleting the lesson does not bring the entry back as importable.
  {
    const store = await readLessonStore(page) as { lessons: { source?: { item: string } }[] };
    store.lessons = store.lessons.filter((lesson) => lesson.source?.item !== "lesson-0001");
    await putLessonStore(page, store);
  }
  await page.reload();
  await openAssistant(page);
  // ADR 0174: after own questions the onboarding chips hide; the quiet beginner link brings them back.
  const beginnerLink = page.getByTestId("guide-beginner-link");
  if (await beginnerLink.count()) await beginnerLink.click();
  await page.getByRole("button", { name: "Tìm bài cộng đồng" }).click();
  await expect(page.getByTestId("community-entry").nth(0).getByRole("button", { name: "Đã có trong Thư viện" })).toBeDisabled();
  await page.goto("/my-lessons");
  await expect(page.getByRole("button", { name: "Lesson 2 nhà hàng" })).toBeVisible();
});

test("a report asks for a reason, shows the contact address, sends once and hides the lesson from this learner", async ({ page }) => {
  const directory = await fakeDirectory(page);
  await seed(page, { worker: false });
  await openChat(page);
  await say(page, "tìm bài");
  const entries = page.getByTestId("community-entry");
  await expect(entries).toHaveCount(5);

  await entries.nth(2).getByRole("button", { name: "Báo cáo" }).click();
  await expect(card(page)).toHaveAttribute("data-step", "reason");
  await expect(card(page)).toContainText("owner@example.com");
  expect(directory.reports).toEqual([]);
  await card(page).getByLabel("Vi phạm bản quyền").check();
  await card(page).getByLabel("Ghi chú").fill("Chép từ BBC");
  await card(page).getByRole("button", { name: "Gửi báo cáo" }).click();

  await expect(card(page)).toHaveAttribute("data-step", "results");
  await expect(card(page)).toContainText("Đã gửi báo cáo");
  await expect(entries).toHaveCount(4);
  expect(directory.reports).toEqual([{ key: "alice.workers.dev/lesson-0003", reason: "copyright", note: "Chép từ BBC" }]);

  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await say(page, "tìm bài");
  await expect(card(page)).toHaveAttribute("data-step", "results");
  await expect(card(page)).not.toContainText("Lesson 3 nhà hàng");
});

test("without a Directory address, a typed community intent starts the install flow directly (r4-C V1b)", async ({ page }) => {
  await seed(page, { worker: false, directory: false });
  await openChat(page);
  await say(page, "tìm bài cộng đồng");
  // No offer card detour: one line names why, then the setup flow starts at once.
  await expect(page.getByRole("dialog", { name: "Trợ lý hướng dẫn" })).toContainText("Chưa có Worker/Directory cộng đồng nào được cấu hình");
  await expect(page.getByTestId("setup-card")).toHaveAttribute("data-step", "method");
  await expect(page.getByTestId("community-card")).toHaveCount(0);
});

test("with the Directory down, searching says so instead of breaking", async ({ page }) => {
  await fakeDirectory(page, { down: true });
  await seed(page, { worker: false });
  await openChat(page);
  await say(page, "tìm bài");
  await expect(card(page)).toHaveAttribute("data-step", "failed");
  await expect(card(page).getByRole("alert")).toContainText("Không có mạng hoặc máy chủ không trả lời");
});

async function publishRestaurant(page: Page) {
  await page.getByRole("button", { name: "Đăng bài", exact: true }).click();
  await card(page).getByRole("button", { name: "At the restaurant (3 câu)" }).click();
  await card(page).getByLabel("Cấp độ").selectOption("beginner");
  await card(page).getByLabel("Chủ đề").fill("nhà hàng");
  await card(page).getByLabel("Tên hiển thị").fill("Alice");
  await card(page).getByLabel("Tôi có quyền chia sẻ nội dung này").check();
  await card(page).getByRole("button", { name: "Đăng", exact: true }).click();
}

test("telling the Directory retries until it answers", async ({ page }) => {
  await fakeOwnWorker(page);
  const directory = await fakeDirectory(page, { registerFailures: 2 });
  await seed(page);
  await openChat(page);
  await publishRestaurant(page);
  await expect(card(page)).toContainText("Mọi người sẽ tìm thấy bài trong vài giây", { timeout: 30_000 });
  expect(directory.registerAttempts).toBe(3);
  expect(directory.registered).toEqual(["https://me.workers.dev/public/feed"]);
  expect(await page.evaluate(() => localStorage.getItem("kwankii.directory.pending.v1"))).toBeNull();
});

test("a Directory report that keeps failing is retried when the app next opens", async ({ page }) => {
  await fakeOwnWorker(page);
  const opts = { registerFailures: 99 };
  const directory = await fakeDirectory(page, opts);
  await seed(page);
  await openChat(page);
  await publishRestaurant(page);
  await expect(card(page)).toContainText("Chưa báo được Directory; app sẽ tự báo lại khi mở lần tới", { timeout: 30_000 });
  expect(directory.registerAttempts).toBe(3);
  expect(await page.evaluate(() => localStorage.getItem("kwankii.directory.pending.v1"))).toContain("me.workers.dev/public/feed");

  opts.registerFailures = 0;
  const before = directory.registerAttempts;
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect.poll(() => directory.registerAttempts).toBeGreaterThan(before);
  await expect.poll(async () => page.evaluate(() => localStorage.getItem("kwankii.directory.pending.v1"))).toBeNull();
});

test("typed commands work inside the community flows, and the place in a publish survives a reload", async ({ page }) => {
  await fakeOwnWorker(page);
  await fakeDirectory(page);
  await seed(page);
  await openChat(page);
  await say(page, "đăng bài");
  await card(page).getByRole("button", { name: "At the restaurant (3 câu)" }).click();
  await expect(card(page)).toHaveAttribute("data-step", "confirm");
  await page.reload();
  await openAssistant(page);
  await expect(card(page)).toHaveAttribute("data-step", "confirm");
  await say(page, "quay lại");
  await expect(card(page)).toHaveAttribute("data-step", "pick");
  await say(page, "hủy");
  await expect(card(page)).toHaveCount(0);
});

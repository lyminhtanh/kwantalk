import { expect, Locator, Page, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Stub speech and Translator at the browser boundary. Speech completes instantly; log is on window.__spoken. */
async function stubBrowser(page: Page, opts: { translator?: boolean; translatorAvailability?: string } = { translator: true }) {
  await page.addInitScript(({ withTranslator, availability }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__spoken = [] as string[];
    // Headless Chromium crashes when the real speech recognition is probed, so tests never reach it.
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
          (w.__spoken as string[]).push(`${u.lang}${u.voice ? "@" + u.voice.voiceURI : ""}:${u.text}`);
          pending = u;
          setTimeout(() => { if (pending === u) { pending = null; u.onend?.(); } }, 20);
        },
        cancel() { pending = null; },
        getVoices: () => [
          { voiceURI: "en-a", name: "Alice", lang: "en-US" },
          { voiceURI: "en-b", name: "Bob", lang: "en-GB" },
          { voiceURI: "vi-a", name: "Linh", lang: "vi-VN" },
        ],
        addEventListener() {},
        removeEventListener() {},
      },
    });
    if (!withTranslator) {
      Object.defineProperty(window, "Translator", { value: undefined, configurable: true });
    } else {
      let installed = availability === "available";
      w.Translator = {
        availability: async () => (installed ? "available" : availability),
        create: async () => {
          installed = true;
          return { translate: async (t: string) => `VI(${t})`, destroy() {} };
        },
      };
    }
    w.LanguageDetector = {
      availability: async () => "available",
      create: async () => ({ detect: async (text: string) => [{ detectedLanguage: /[à-ỹ]/i.test(text) ? "vi" : "en", confidence: 0.95 }], destroy() {} }),
    };
  }, { withTranslator: opts.translator ?? true, availability: opts.translatorAvailability ?? "available" });
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

async function gotoTab(page: Page, name: string) {
  if (name === "Nhập") {
    await page.getByRole("link", { name: /Thêm bài/ }).click();
    return;
  }
  if (name === "Cài đặt") {
    // the gear is hidden on the settings page itself
    if (!page.url().includes("/settings")) await page.getByRole("link", { name: "Cài đặt" }).click();
    return;
  }
  await page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name }).click();
}

async function setPauseScale(page: Page, value: string) {
  await page.evaluate((v) => {
    const key = "kwankii.settings.v1";
    const current = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    current.pauseScale = Number(v);
    localStorage.setItem(key, JSON.stringify(current));
  }, value);
  await page.reload();
}

async function gradeOk(page: Page, count: number) {
  const okButton = page.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true });
  for (let i = 0; i < count; i += 1) {
    await okButton.click();
  }
}

async function openAdvanced(page: Page) {
  // Settings tiers replaced the old disclosures; only the Cloudflare card still collapses.
  const toggle = page.getByTestId("cf-toggle");
  await toggle.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if ((await toggle.getAttribute("aria-expanded").catch(() => null)) === "false") {
    await toggle.click();
    return;
  }
  try {
    await expect.poll(() => toggle.getAttribute("aria-expanded"), { timeout: 1500, intervals: [100, 200, 400, 800] }).toBe("false");
    await toggle.click();
  } catch {
    // The card is expanded and staying expanded (Worker features never became known).
  }
}

/** Recording sources now live behind the import source tabs (ADR 0024). */
async function openMoreWays(page: Page) {
  await page.getByRole("tab", { name: "Ghi âm Tab / Mic" }).click();
}

async function createLesson(page: Page, title: string, lines: string) {
  await gotoTab(page, "Nhập");
  await page.getByLabel("Câu cần học").fill(lines);
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await page.locator("#lesson-title").fill(title);
}

const save = (page: Page) => page.getByRole("button", { name: /Lưu bài học/ });

/** Secondary card actions (edit, tags, original audio, delete) live in the ⋮ overflow menu. */
async function openLessonMenu(card: Locator) {
  await card.getByRole("button", { name: "Tùy chọn khác" }).click();
}
const sheet = (page: Page) => page.getByRole("dialog");

test("create, translate, save, edit, play, pause/resume, complete, export, import", async ({ page }, testInfo) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");

  // malformed lines: reported by number, save blocked, draft kept
  await createLesson(page, "Cafe", "Hello there.\n\nA | B | C\nI am fine. |\nThanks. | Cảm ơn.");
  await expect(page.getByRole("region", { name: "Kiểm tra bản dịch" }).locator(".error-box")).toContainText("Dòng 3");
  await expect(page.getByRole("region", { name: "Kiểm tra bản dịch" }).locator(".error-box")).not.toContainText("Dòng 4");
  await expect(save(page)).toBeDisabled();

  // fix: mixed lines, blank ignored, duplicate kept
  await page.getByLabel("Câu cần học").fill("Hello there.\n\nHello there.\nThanks. | Cảm ơn.");
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await expect(page.getByLabel("Câu tiếng Anh 3")).toHaveValue("Thanks.");
  // the language pack is already on the device, so missing meanings are filled in without a click
  await expect(page.getByLabel("Nghĩa tiếng Việt 1")).toHaveValue("VI(Hello there.)");
  await expect(page.getByRole("button", { name: "Dịch câu còn thiếu" })).toHaveCount(0);
  await page.getByLabel("Nghĩa tiếng Việt 2").fill("Xin chào (sửa)");

  await expect(page.locator("#lesson-title")).toHaveValue("Cafe");
  await page.locator("#lesson-title").fill("");
  await expect(save(page)).toBeEnabled();
  await page.locator("#lesson-title").fill("Cafe");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("2 bài", { exact: true })).toBeVisible();

  // duplicate title gets suffix
  await createLesson(page, "Cafe", "One. | Một.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await expect(page.getByTestId("lesson-Cafe (2)")).toBeVisible();

  // persists across reload
  await page.reload();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("3 bài", { exact: true })).toBeVisible();

  // reorder, then mark difficult by self-grading Chưa ổn during playback
  const first = page.getByTestId("lesson-Cafe");
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Sửa bài", exact: true }).click();
  await first.getByLabel("Chuyển xuống").first().click();
  await expect(first.getByLabel("Sửa câu Anh 1")).toHaveValue("Hello there.");

  // remove + undo
  await first.getByLabel("Xóa câu").first().click();
  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(first.getByLabel("Sửa câu Anh 1")).toHaveValue("Hello there.");
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Xong" }).click();

  // mark the first pair difficult by self-grading Chưa ổn after its reveal
  await first.getByRole("button", { name: "Học", exact: true }).click();
  await sheet(page).getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click();
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await expect(page.getByText("1 câu bạn thấy chưa ổn")).toBeVisible();

  // whole-lesson playback order from the second pair: vi, then en twice
  await page.evaluate(() => ((window as unknown as { __spoken: string[] }).__spoken.length = 0));
  await first.getByRole("button", { name: /Tiếp tục/ }).click();
  await gradeOk(page, 2);
  await expect(sheet(page).getByText("Xong rồi")).toBeVisible({ timeout: 15_000 });
  const log = await spoken(page);
  expect(log.slice(0, 3)).toEqual(["vi-VN:VI(Hello there.)", "en-US:Hello there.", "en-US:Hello there."]);
  expect(log).toHaveLength(6);
  await sheet(page).getByRole("button", { name: "Về trang Học" }).click();
  await expect(first.getByRole("button", { name: /Học lại/ })).toBeVisible();

  // difficult review: each marked pair once
  await page.evaluate(() => ((window as unknown as { __spoken: string[] }).__spoken.length = 0));
  await page.getByRole("button", { name: "Ôn câu khó" }).click();
  await expect.poll(async () => (await spoken(page)).length).toBe(3);

  // pause / resume keeps position and does not complete
  await gotoTab(page, "Cài đặt");
  await setPauseScale(page, "3");
  await gotoTab(page, "Thư viện");
  await first.getByRole("button", { name: /Học lại/ }).click();
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(first.getByText("Đã học xong")).toHaveCount(0);

  // export (Sao lưu now lives in Settings)
  await gotoTab(page, "Cài đặt");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất bài và tiến độ" }).click(),
  ]);
  const backup = testInfo.outputPath("backup.json");
  await download.saveAs(backup);
  const data = JSON.parse(readFileSync(backup, "utf8"));
  expect(data.lessons).toHaveLength(3);

  // invalid import is all-or-nothing
  const bad = testInfo.outputPath("bad.json");
  writeFileSync(bad, JSON.stringify({ ...data, lessons: [...data.lessons, { id: "x" }] }));
  await page.getByTestId("import-file").setInputFiles(bad);
  await expect(page.getByText(/File sao lưu không hợp lệ/)).toBeVisible();

  // valid import keeps colliding lessons separately
  await page.getByTestId("import-file").setInputFiles(backup);
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("6 bài", { exact: true })).toBeVisible();
  await expect(page.getByTestId(/^lesson-Cafe/).last()).toContainText("Cafe (");

  // delete whole lesson asks confirmation in the card; keeping it changes nothing
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Xóa bài", exact: true }).click();
  await expect(first.getByRole("button", { name: "Xóa bài này" })).toBeVisible();
  await first.getByRole("button", { name: "Không, giữ nguyên" }).click();
  await expect(page.getByText("6 bài", { exact: true })).toBeVisible();
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Xóa bài", exact: true }).click();
  await first.getByRole("button", { name: "Xóa bài này" }).click();
  await expect(page.getByText("5 bài", { exact: true })).toBeVisible();
});

test("shows notice when Translator API is missing and keeps manual entry", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("Good morning.");
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await page.locator("#lesson-title").fill("Manual");
  await page.getByRole("button", { name: "Dịch câu còn thiếu" }).click();
  await expect(page.getByText(/chưa có Translator API/)).toBeVisible();
  await page.getByLabel("Nghĩa tiếng Việt 1").fill("Chào buổi sáng.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("2 bài", { exact: true })).toBeVisible();
});

test("theme choice persists and sets data-theme", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Tối" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("radio", { name: "Sáng" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("sync settings use the configured Worker, expose progress, and keep audio sync optional", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({
      enabled: true,
      url: "https://sync.example.test",
      key: "test-key",
      storeClips: true,
    }));
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [{
        id: "sync-test-lesson",
        title: "Sync test",
        createdAt: "2026-12-01T00:00:00.000Z",
        pairs: [{
          id: "sync-test-pair",
          english: "Hello.",
          vietnamese: "Xin chào.",
          difficult: true,
          stats: { attempts: 1, best: 0.9, last: 0.9 },
          attempts: [{ id: "sync-test-attempt", at: "2026-12-01T00:00:00.000Z", score: 0.9 }],
        }],
        currentIndex: 0,
        completed: false,
        published: { at: "2026-12-01T00:00:00.000Z" },
      }],
    }));
  });
  let syncReads = 0;
  let audioReads = 0;
  const uploaded: Record<string, unknown>[] = [];
  await page.route("https://sync.example.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/sync/audio") {
      audioReads += 1;
      await route.fulfill({ json: { keys: [], cursor: "", complete: true } });
      return;
    }
    if (url.pathname === "/health") {
      await route.fulfill({ json: { ok: true, features: ["sync"] } });
      return;
    }
    if (url.pathname === "/sync" && route.request().method() === "GET") {
      syncReads += 1;
      await route.fulfill({ json: { keys: [], cursor: "", complete: true } });
      return;
    }
    if (url.pathname.startsWith("/sync/") && route.request().method() === "PUT") {
      uploaded.push(route.request().postDataJSON() as Record<string, unknown>);
    }
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto("/settings");
  await openAdvanced(page);
  await page.getByLabel("Bật đồng bộ bài học và tiến độ").check();
  await expect(page.getByRole("status")).toContainText("Đã đồng bộ");
  await expect.poll(() => syncReads).toBeGreaterThan(0);
  await expect.poll(() => uploaded.map((item) => item.kind)).toEqual(expect.arrayContaining(["lesson", "progress"]));
  const lessonRevision = uploaded.find((item) => item.kind === "lesson");
  expect(lessonRevision?.lesson).not.toHaveProperty("published");
  await expect(page.getByRole("button", { name: "Khôi phục bản sao" })).toBeVisible();
  await expect.poll(() => audioReads).toBe(0);

  await page.getByLabel("Đồng bộ bản ghi và câu giọng đám mây").check();
  await expect.poll(() => audioReads).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Đồng bộ ngay" }).click();
  await expect(page.getByRole("status")).toContainText("Đã đồng bộ");
});

test("cloudflare section disables the toggle whose feature the Worker lacks", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: true, url: "https://sync-only.test", key: "secret-key", storeClips: true }));
  });
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await page.route("https://sync-only.test/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith("/health")) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ok: true, features: ["sync"] }) });
    return route.fulfill({ status: 404, headers: cors, body: "{}" });
  });

  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await expect(page.getByText("Cloudflare của bạn", { exact: true })).toBeVisible();
  await expect(page.getByText(/Giọng đám mây: chưa có trên Worker/)).toBeVisible();
  await expect(page.getByText(/Đồng bộ thiết bị: sẵn sàng trên Worker/)).toBeVisible();
  await expect(page.getByLabel("Bật giọng đám mây")).toBeDisabled();
  await expect(page.getByLabel("Bật đồng bộ bài học và tiến độ")).toBeEnabled();
});

test("voice picker saves a voice per language and uses it for speech", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Giọng tiếng Anh").locator("option")).toHaveCount(3);
  await expect(page.getByLabel("Giọng tiếng Việt").locator("option")).toHaveCount(2);

  await page.getByLabel("Giọng tiếng Anh").selectOption({ label: "Bob (en-GB)" });
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(() => spoken(page)).toContain("en-US@en-b:Hello, this is how I sound.");

  await page.reload();
  await expect(page.getByLabel("Giọng tiếng Anh")).toHaveValue("browser:en-b");
  await page.getByLabel("Giọng tiếng Anh").selectOption("");
  await page.reload();
  await expect(page.getByLabel("Giọng tiếng Anh")).toHaveValue("");
});

test("cloud voice speaks English through the worker, caches audio, and falls back on quota errors", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__played = 0;
    class FakeAudio {
      onended: (() => void) | null = null; onerror: (() => void) | null = null; playbackRate = 1;
      constructor(public src: string) {}
      play() { (w.__played as number) += 1; setTimeout(() => this.onended?.(), 10); return Promise.resolve(); }
      pause() {}
    }
    w.Audio = FakeAudio;
  });
  let calls = 0;
  let quota = false;
  const auth: string[] = [];
  await page.route("https://voice.test/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith("/health")) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ok: true, features: ["tts", "ai-review", "ai-guide"] }) });
    calls += 1;
    auth.push(request.headers()["authorization"] ?? "");
    if (quota) return route.fulfill({ status: 429, headers: cors, body: "{}" });
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "audio/mpeg" }, body: "MP3" });
  });

  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ Worker").fill("https://voice.test");
  await page.getByLabel("App key").fill("secret-key");
  await page.getByRole("button", { name: "Thử kết nối" }).click();
  await openAdvanced(page);
  await expect(page.getByText(/Kết nối được/)).toBeVisible();

  // disabled until switched on: English still uses the browser voice
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(async () => (await spoken(page)).length).toBe(1);
  expect(calls).toBe(0);

  await page.getByLabel("Bật giọng đám mây").check();
  await expect(page.getByLabel("Giọng tiếng Anh").locator("option")).toHaveCount(3 + 12);
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(() => calls).toBe(1);
  expect(auth[0]).toBe("Bearer secret-key");

  // same sentence again comes from the browser cache, not the worker
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __played: number }).__played)).toBe(2);
  expect(calls).toBe(1);

  // Vietnamese never goes to the worker
  await page.getByRole("button", { name: "Nghe thử" }).nth(1).click();
  await expect.poll(async () => (await spoken(page)).some((item) => item.startsWith("vi-VN"))).toBe(true);
  expect(calls).toBe(1);

  // quota error: new sentence falls back to the browser voice and tells the learner
  // another speaker: the sentence stored under the first speaker plays instead of a new request (ADR 0010)
  quota = true;
  await page.getByLabel("Giọng tiếng Anh").selectOption({ label: "Luna (đám mây) (en-US)" });
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __played: number }).__played)).toBe(3);
  expect(calls).toBe(1);

  // quota error on a sentence that is not stored: falls back to the browser voice and tells the learner
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Xóa bộ nhớ giọng" }).click();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  const before = (await spoken(page)).length;
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(async () => (await spoken(page)).length).toBe(before + 1);
  expect(calls).toBe(2);
  await expect(page.getByText(/Đang dùng giọng trình duyệt/)).toBeVisible();
});

test("cloud voice guide serves a download whose checksum matches the page", async ({ page, request }) => {
  await page.goto("/cloud-voice");
  const shown = (await page.getByTestId("script-sha").textContent())?.trim();
  const response = await request.get("/setup/cloud-voice-macos.sh");
  expect(response.ok()).toBe(true);
  const body = await response.body();
  const { createHash } = await import("node:crypto");
  expect(createHash("sha256").update(body).digest("hex")).toBe(shown);
  expect(body.toString("utf8")).toContain("wrangler");
  await expect(page.getByRole("link", { name: /Tải cloud-voice-macos.sh/ })).toHaveAttribute("download", "");

  const worker = await request.get("/setup/cloud-voice-worker.js");
  const workerHash = createHash("sha256").update(await worker.body()).digest("hex");
  expect(body.toString("utf8")).toContain(workerHash);
});

test("guide chat answers from bundled pages, links to the feature, and admits unknown topics", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const ask = async (question: string) => {
    await page.getByLabel("Câu hỏi cho trợ lý").fill(question);
    await page.getByRole("button", { name: "Hỏi", exact: true }).click();
  };

  await ask("Làm sao đồng bộ bài sang máy khác?");
  const backup = page.getByTestId("guide-backup");
  await expect(backup).toBeVisible();
  // Several matches show titles only (ADR 0026); tapping the title asks again and opens that page in full.
  await backup.click();
  await expect(page.getByTestId("guide-backup").last()).toContainText("mục Sao lưu");

  await ask("muốn dùng giọng cloudflare miễn phí");
  const cloud = page.getByTestId("guide-cloud-voice").last();
  await expect(cloud).toBeVisible();

  await ask("xyzzy plugh");
  await expect(page.getByText(/chưa có hướng dẫn cho câu này/)).toBeVisible();

  // The guide stays inside the bot: the script downloads in place, no navigation to /cloud-voice.
  const download = cloud.getByRole("link", { name: /Tải script cài đặt/ });
  await expect(download).toHaveAttribute("download", "");
  await download.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "Trợ lý hướng dẫn" })).toBeVisible();
});

test("settings opens the guide with the cloud voice answer", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Hỏi trợ lý cách cài" }).click();
  await expect(page.getByTestId("guide-cloud-voice")).toBeVisible();
});

/** Fake tab capture, microphone, and speech recognition. Recognition "hears" two phrases shortly after start(track). */
async function stubRecording(page: Page, opts: { recognition?: "available" | "unavailable" | "none"; microphone?: "ok" | "denied" | "none" } = {}) {
  await page.addInitScript(({ mode, microphone }) => {
    const w = window as unknown as Record<string, unknown>;
    const fakeStream = async () => {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      oscillator.connect(destination);
      oscillator.start();
      return destination.stream;
    };
    navigator.mediaDevices.getDisplayMedia = fakeStream;
    navigator.mediaDevices.getUserMedia = async () => {
      if (microphone === "denied") throw new DOMException("denied", "NotAllowedError");
      if (microphone === "none") return new MediaStream();
      return fakeStream();
    };
    if (mode === "none") return;
    w.__recNetwork = [] as boolean[];
    class FakeRecognition {
      lang = ""; continuous = false; interimResults = false; processLocally?: boolean;
      onresult: ((event: unknown) => void) | null = null; onerror: unknown = null; onend: (() => void) | null = null;
      static available = async () => mode;
      static install = async () => true;
      private timers: number[] = [];
      private results: { isFinal: boolean; 0: { transcript: string } }[] = [];
      private emit(text: string) {
        this.results.push({ isFinal: true, 0: { transcript: text } });
        this.onresult?.({ resultIndex: this.results.length - 1, results: this.results });
      }
      start(track?: MediaStreamTrack) {
        (w.__recNetwork as boolean[]).push(this.processLocally !== true);
        if (!track) {
          // microphone: answer with the next scripted phrase, or stay silent for ""
          const phrase = ((w.__heard as string[] | undefined) ?? []).shift();
          if (phrase) this.timers.push(window.setTimeout(() => this.emit(phrase), 200));
          return;
        }
        this.timers.push(window.setTimeout(() => this.emit("Hello there. How are you today?"), 400));
        this.timers.push(window.setTimeout(() => this.emit("I am fine."), 900));
      }
      stop() { this.timers.forEach(clearTimeout); window.setTimeout(() => this.onend?.(), 10); }
      abort() { this.stop(); }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: FakeRecognition, configurable: true, writable: true });
  }, { mode: opts.recognition ?? "available", microphone: opts.microphone ?? "ok" });
}

const audioRows = (page: Page) =>
  page.evaluate(() => new Promise<number>((resolve) => {
    const open = indexedDB.open("kwankii-audio", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("recordings", { keyPath: "lessonId" });
    open.onsuccess = () => {
      const count = open.result.transaction("recordings").objectStore("recordings").count();
      count.onsuccess = () => resolve(count.result);
    };
  }));

test("record a tab, review sentences, keep the audio, play it back, and delete it with the lesson", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);

  await page.getByRole("button", { name: "Ghi âm từ tab" }).click();
  await expect(page.getByTestId("live-text")).toContainText("Hello there. How are you today?");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /^Dừng/ }).click();

  await expect(page.getByLabel("Câu cần học")).toHaveValue("Hello there.\nHow are you today?\nI am fine.");
  expect((await page.evaluate(() => (window as unknown as { __recNetwork: boolean[] }).__recNetwork))[0]).toBe(false);

  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await expect(page.locator("#lesson-title")).toHaveValue(/^Ghi âm /);
  for (const [index, text] of ["Xin chào.", "Bạn khỏe không?", "Tôi khỏe."].entries()) {
    await page.getByLabel(`Nghĩa tiếng Việt ${index + 1}`).fill(text);
  }
  await save(page).click();
  await expect.poll(() => audioRows(page)).toBe(1);

  await gotoTab(page, "Thư viện");
  await expect(page).toHaveURL(/\/my-lessons$/);
  await page.reload();
  const card = page.getByTestId(/^lesson-Ghi âm/);
  await openLessonMenu(card);
  await expect(card.getByRole("button", { name: "Nghe bản gốc" })).toBeVisible();
  await card.getByRole("button", { name: "Sửa bài", exact: true }).click();
  await expect(card.getByLabel("Nghe câu gốc 2 (xấp xỉ)")).toBeVisible();
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Nghe bản gốc" }).click();
  await openLessonMenu(card);
  await expect(card.getByRole("button", { name: "Dừng bản gốc" })).toBeVisible();
  await card.getByRole("button", { name: "Dừng bản gốc" }).click();

  await openLessonMenu(card);
  await card.getByRole("button", { name: "Xóa bản ghi" }).click();
  await card.getByRole("button", { name: "Xóa bản ghi này" }).click();
  await expect(card.getByRole("button", { name: "Nghe bản gốc" })).toHaveCount(0);
  expect(await audioRows(page)).toBe(0);
  await expect(card).toContainText("3 câu");
});

test("record with the device microphone, review sentences, and keep the audio", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);

  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();
  await expect(page.getByTestId("live-text")).toContainText("Hello there. How are you today?");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /^Dừng/ }).click();

  await expect(page.getByLabel("Câu cần học")).toHaveValue("Hello there.\nHow are you today?\nI am fine.");

  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await expect(page.locator("#lesson-title")).toHaveValue(/^Ghi âm micro /);
  for (const [index, text] of ["Xin chào.", "Bạn khỏe không?", "Tôi khỏe."].entries()) {
    await page.getByLabel(`Nghĩa tiếng Việt ${index + 1}`).fill(text);
  }
  await save(page).click();
  await expect.poll(() => audioRows(page)).toBe(1);
});

test("microphone recording explains when the microphone is refused", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page, { microphone: "denied" });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);

  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();
  await expect(page.locator(".error-box")).toContainText("chưa cho phép micro");
});

test("recording shows live translations and keeps them in the draft pairs", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);

  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();
  await expect(page.getByTestId("live-text")).toContainText("VI(Hello there. How are you today?)");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /^Dừng/ }).click();

  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await expect(page.getByLabel("Nghĩa tiếng Việt 1", { exact: true })).toHaveValue("VI(Hello there.)");
  await expect(page.getByLabel("Nghĩa tiếng Việt 2", { exact: true })).toHaveValue("VI(How are you today?)");
  await expect(page.getByLabel("Nghĩa tiếng Việt 3", { exact: true })).toHaveValue("VI(I am fine.)");
});

test("the translation pack can be installed from the recording panel before recording", async ({ page }) => {
  await stubBrowser(page, { translatorAvailability: "downloadable" });
  await stubRecording(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);

  await page.getByRole("button", { name: "Cài gói dịch" }).click();
  await expect(page.getByRole("button", { name: "Cài gói dịch" })).toHaveCount(0);

  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();
  await expect(page.getByTestId("live-text")).toContainText("VI(Hello there. How are you today?)");
  await page.getByRole("button", { name: /^Dừng/ }).click();
});

test("deleting a lesson also deletes its recording", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm từ tab" }).click();
  await expect(page.getByTestId("live-text")).toContainText("Hello there.");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /^Dừng/ }).click();
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  for (const index of [1, 2, 3]) await page.getByLabel(`Nghĩa tiếng Việt ${index}`).fill(`Câu ${index}`);
  await save(page).click();
  await expect.poll(() => audioRows(page)).toBe(1);
  await gotoTab(page, "Thư viện");
  await openLessonMenu(page.getByTestId(/^lesson-Ghi âm/));
  await page.getByTestId(/^lesson-Ghi âm/).getByRole("button", { name: "Xóa bài", exact: true }).click();
  await page.getByTestId(/^lesson-Ghi âm/).getByRole("button", { name: "Xóa bài này" }).click();
  await expect.poll(() => audioRows(page)).toBe(0);
});

test("recording needs consent when only network recognition exists,", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page, { recognition: "unavailable" });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await expect(page.getByRole("button", { name: "Ghi âm từ tab" })).toBeDisabled();
  await page.getByLabel(/Tôi đồng ý để trình duyệt gửi âm thanh/).check();
  await expect(page.getByRole("button", { name: "Ghi âm từ tab" })).toBeEnabled();
});

test("recording explains when speech recognition is missing", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page, { recognition: "none" });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await expect(page.getByText(/Tạo bài từ âm thanh/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ghi âm từ tab" })).toHaveCount(0);
});

test("media session shows the lesson, follows playback, and handles lock-screen buttons", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const handlers: Record<string, () => void> = {};
    w.__ms = handlers;
    w.__silentPlays = 0;
    const session = navigator.mediaSession;
    const original = session.setActionHandler.bind(session);
    session.setActionHandler = (action, handler) => {
      if (handler) handlers[action] = handler as () => void;
      else delete handlers[action];
      original(action, handler);
    };
    class FakeAudio {
      loop = false; constructor(public src: string) {}
      play() { (w.__silentPlays as number) += 1; return Promise.resolve(); }
      pause() {}
    }
    w.Audio = FakeAudio;
  });
  const media = () => page.evaluate(() => ({ title: navigator.mediaSession.metadata?.title ?? null, artist: navigator.mediaSession.metadata?.artist ?? null, state: navigator.mediaSession.playbackState }));
  const press = (action: string) => page.evaluate((name) => (window as unknown as { __ms: Record<string, () => void> }).__ms[name](), action);

  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "3");
  await createLesson(page, "Media", "One. | Một.\nTwo. | Hai.\nThree. | Ba.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  expect((await media()).title).toBeNull();

  await page.getByTestId("lesson-Media").getByRole("button", { name: "Học", exact: true }).click();
  await expect.poll(media).toMatchObject({ title: "Media", artist: "Câu 1/3", state: "playing" });
  expect(await page.evaluate(() => (window as unknown as { __silentPlays: number }).__silentPlays)).toBeGreaterThan(0);

  await press("nexttrack");
  await expect.poll(media).toMatchObject({ artist: "Câu 2/3", state: "playing" });
  await press("previoustrack");
  await expect.poll(media).toMatchObject({ artist: "Câu 1/3" });

  await press("pause");
  await expect.poll(media).toMatchObject({ title: "Media", state: "paused" });
  await expect(page.getByRole("dialog").getByRole("button", { name: "Phát" })).toBeVisible();

  await press("play");
  await expect.poll(media).toMatchObject({ state: "playing" });

  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await openLessonMenu(page.getByTestId("lesson-Media"));
  await page.getByTestId("lesson-Media").getByRole("button", { name: "Xóa bài", exact: true }).click();
  await page.getByTestId("lesson-Media").getByRole("button", { name: "Xóa bài này" }).click();
  await expect.poll(media).toMatchObject({ title: null, state: "none" });
});

test("translation waits for a click when the language pack must be downloaded, and non-English lines are flagged", async ({ page }) => {
  await stubBrowser(page, { translator: true, translatorAvailability: "downloadable" });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("Good morning everyone.\nXin chào các bạn, hôm nay thế nào?\nOk.");
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await page.locator("#lesson-title").fill("Mixed");

  await expect(page.getByTestId("language-warning")).toContainText("Câu 2");
  await expect(page.getByTestId("language-warning")).not.toContainText("Câu 3");
  await expect(page.getByLabel("Nghĩa tiếng Việt 1")).toHaveValue("");
  await page.getByRole("button", { name: "Dịch câu còn thiếu" }).click();
  await expect(page.getByLabel("Nghĩa tiếng Việt 1")).toHaveValue("VI(Good morning everyone.)");
  await expect(save(page)).toBeEnabled();
});

async function recordLesson(page: Page) {
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm từ tab" }).click();
  await expect(page.getByTestId("live-text")).toContainText("Hello there.");
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /^Dừng/ }).click();
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  for (const index of [1, 2, 3]) await page.getByLabel(`Nghĩa tiếng Việt ${index}`).fill(`Câu ${index}`);
  await save(page).click();
  await expect.poll(() => audioRows(page)).toBe(1);
}

test("zip backup with recordings restores audio on new lesson ids, and a damaged zip changes nothing", async ({ page }, testInfo) => {
  await stubBrowser(page);
  await stubRecording(page);
  await recordLesson(page);
  await gotoTab(page, "Cài đặt");

  // without the options the backup is plain JSON
  const [plain] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Xuất bài và tiến độ" }).click()]);
  expect(plain.suggestedFilename()).toMatch(/\.json$/);

  await page.getByLabel("Kèm bản ghi âm của các bài").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Xuất bài và tiến độ" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const zipPath = testInfo.outputPath("backup.zip");
  await download.saveAs(zipPath);
  const bytes = readFileSync(zipPath);
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.includes(Buffer.from("manifest.json"))).toBe(true);
  expect(bytes.includes(Buffer.from("audio/recordings/"))).toBe(true);

  // importing next to the original keeps both, with their own audio
  await page.getByTestId("import-file").setInputFiles(zipPath);
  await expect(page.getByText(/Kèm 1 bản ghi/)).toBeVisible();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("4 bài", { exact: true })).toBeVisible();
  await expect.poll(() => audioRows(page)).toBe(2);
  await openLessonMenu(page.getByTestId(/^lesson-Ghi âm/).first());
  await expect(page.getByTestId(/^lesson-Ghi âm/).first().getByRole("button", { name: "Nghe bản gốc" })).toBeVisible();

  // deleting the original leaves the imported copy playable
  await page.getByTestId(/^lesson-Ghi âm/).first().getByRole("button", { name: "Xóa bài", exact: true }).click();
  await page.getByTestId(/^lesson-Ghi âm/).first().getByRole("button", { name: "Xóa bài này" }).click();
  await expect.poll(() => audioRows(page)).toBe(1);
  await openLessonMenu(page.getByTestId(/^lesson-Ghi âm/).first());
  await expect(page.getByTestId(/^lesson-Ghi âm/).first().getByRole("button", { name: "Nghe bản gốc" })).toBeVisible();

  // a damaged zip is rejected as a whole
  const damaged = Buffer.from(bytes);
  damaged[Math.floor(damaged.length / 2)] ^= 0xff;
  const badPath = testInfo.outputPath("damaged.zip");
  writeFileSync(badPath, damaged);
  await gotoTab(page, "Cài đặt");
  await page.getByTestId("import-file").setInputFiles(badPath);
  await expect(page.getByText(/File sao lưu không hợp lệ/)).toBeVisible();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("3 bài", { exact: true })).toBeVisible();
  expect(await audioRows(page)).toBe(1);
});

test("voice store: saves spoken sentences, prefetches a lesson, stops at the quota, and travels in a zip", async ({ page }, testInfo) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    class FakeAudio {
      onended: (() => void) | null = null; onerror: (() => void) | null = null; playbackRate = 1;
      constructor(public src: string) {}
      play() { setTimeout(() => this.onended?.(), 10); return Promise.resolve(); }
      pause() {}
    }
    w.Audio = FakeAudio;
  });
  const requested: string[] = [];
  let quota = false;
  await page.route("https://voice.test/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith("/health")) return route.fulfill({ status: 200, headers: cors, body: "{}" });
    requested.push((request.postDataJSON() as { text: string }).text);
    if (quota) return route.fulfill({ status: 429, headers: cors, body: "{}" });
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "audio/mpeg" }, body: "MP3-BYTES" });
  });

  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ Worker").fill("https://voice.test");
  await page.getByLabel("App key").fill("secret-key");
  await page.getByLabel("Bật giọng đám mây").check();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu");

  // switching the store off means every play asks the worker
  await page.getByLabel("Lưu câu đã đọc trên máy").uncheck();
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(() => requested.length).toBe(1);
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(() => requested.length).toBe(2);
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu");

  // switching it on stores the sentence, and a replay is free
  await page.getByLabel("Lưu câu đã đọc trên máy").check();
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 1 câu", { timeout: 10_000 });
  await page.getByRole("button", { name: "Nghe thử" }).first().click();
  await page.waitForTimeout(300);
  expect(requested.length).toBe(3);

  // prefetch: duplicates and stored sentences cost nothing
  await createLesson(page, "Fetch", "Good morning.\nGood morning.\nSee you soon.\nHave a nice day.\nThank you.");
  await page.getByLabel("Nghĩa tiếng Việt 1").fill("a");
  await save(page).click();
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await expect(page.getByTestId("voice-store")).toContainText(/Đã lưu \d+ câu/, { timeout: 10_000 });
  if (!(await page.getByTestId("voice-store").innerText()).includes("Đã lưu 0 câu")) {
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Xóa bộ nhớ giọng" }).click();
    await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  }
  requested.length = 0;
  await gotoTab(page, "Thư viện");
  const card = page.getByTestId("lesson-Fetch");
  quota = true;
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Tải giọng cho cả bài" }).click();
  await expect(page.getByText(/Hết hạn mức miễn phí hôm nay/)).toBeVisible();
  const afterQuota = requested.length;
  expect(afterQuota).toBe(1); // stopped at the first 429
  quota = false;
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Tải giọng cho cả bài" }).click();
  await expect(page.getByText(/Đã tải 4 câu/)).toBeVisible();
  expect(requested.length - afterQuota).toBe(4); // four distinct sentences, the duplicate is not fetched twice
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Tải giọng cho cả bài" }).click();
  await expect(page.getByText(/đã được lưu sẵn/)).toBeVisible();

  // the voice store goes into a zip and back
  await gotoTab(page, "Cài đặt");
  await page.getByLabel("Kèm giọng đám mây đã lưu").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Xuất bài và tiến độ" }).click()]);
  const zipPath = testInfo.outputPath("voice.zip");
  await download.saveAs(zipPath);
  expect(readFileSync(zipPath).includes(Buffer.from("audio/voice/00001.mp3"))).toBe(true);

  await openAdvanced(page);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Xóa bộ nhớ giọng" }).click();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  await page.getByTestId("import-file").setInputFiles(zipPath);
  await expect(page.getByRole("status").filter({ hasText: /câu giọng đám mây/ })).toBeVisible();
  await expect(page.getByTestId("voice-store")).toContainText(/Đã lưu [1-9]\d* câu/, { timeout: 10_000 });
});

async function speakingSetup(page: Page, heard: string[], recognition: "available" | "unavailable" = "available") {
  await stubBrowser(page);
  await stubRecording(page, { recognition });
  await page.addInitScript((phrases) => {
    const w = window as unknown as Record<string, unknown>;
    w.__heard = phrases;
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  }, heard);
}

/** Like speakingSetup, but the fake recognition plays a scripted timeline (final phrase, pause, more speech) instead of one phrase per start. */
async function speakingSetupScripted(page: Page, script: { atMs: number; index: number; final: boolean; text: string }[]) {
  await stubBrowser(page);
  await page.addInitScript((events) => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
    class FakeRecognition {
      lang = ""; continuous = false; interimResults = false; processLocally?: boolean;
      onresult: ((event: unknown) => void) | null = null; onerror: unknown = null; onend: (() => void) | null = null;
      static available = async () => "available";
      static install = async () => true;
      private timers: number[] = [];
      private results: { isFinal: boolean; 0: { transcript: string } }[] = [];
      start() {
        for (const ev of events) {
          this.timers.push(window.setTimeout(() => {
            this.results[ev.index] = { isFinal: ev.final, 0: { transcript: ev.text } };
            this.onresult?.({ resultIndex: ev.index, results: this.results });
          }, ev.atMs));
        }
      }
      stop() { this.timers.forEach(clearTimeout); window.setTimeout(() => this.onend?.(), 10); }
      abort() { this.stop(); }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: FakeRecognition, configurable: true, writable: true });
  }, script);
}

test("speaking mode keeps the microphone on through a mid-sentence pause and hears the rest", async ({ page }) => {
  await speakingSetupScripted(page, [
    { atMs: 200, index: 0, final: true, text: "See you" },
    { atMs: 1100, index: 1, final: false, text: "soon" },
    { atMs: 1500, index: 1, final: true, text: "soon" },
  ]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Bật chế độ nói").check();
  await createLesson(page, "Pause", "See you soon. | Hẹn gặp lại.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Pause").getByRole("button", { name: "Học", exact: true }).click();

  const feedback = page.getByTestId("speaking-feedback");
  await expect(feedback).toContainText("✓ Máy nghe đúng", { timeout: 15_000 });
  await expect(feedback).toContainText("Máy nghe: “See you soon”");
});

test("speaking mode scores a wrong answer, shows what was heard, saves stats, and can mark the sentence difficult", async ({ page }) => {
  await speakingSetup(page, ["see yo"]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.5");
  await openAdvanced(page);
  await page.getByLabel("Bật chế độ nói").check();
  await expect(page.getByLabel("Bật chế độ nói")).toBeChecked();
  await createLesson(page, "Say", "See you soon. | Hẹn gặp lại.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Say").getByRole("button", { name: "Học", exact: true }).click();

  const feedback = page.getByTestId("speaking-feedback");
  await expect(feedback).toContainText("✗ Chưa đúng", { timeout: 15_000 });
  await expect(feedback).toContainText("Máy nghe: “see yo”");
  await expect(feedback.locator(".speaking-words .miss")).toHaveCount(2);
  await expect(feedback.locator(".speaking-words .ok")).toHaveCount(1);
  await expect(feedback).toContainText("Tốt nhất 33% · 1 lần thử");
  await sheet(page).getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click();
  await expect(page.getByTestId("speaking-summary")).toContainText("0/1");
  await expect(feedback.getByRole("button", { name: "Đánh dấu khó" })).toHaveCount(0);

  await page.reload();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("1 câu bạn thấy chưa ổn")).toBeVisible();
});

test("speaking mode counts only heard answers in the lesson summary", async ({ page }) => {
  await speakingSetup(page, ["good morning", "see you soon", ""]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await openAdvanced(page);
  await page.getByLabel("Bật chế độ nói").check();
  await createLesson(page, "Trio", "Good morning. | Chào buổi sáng.\nSee you soon. | Hẹn gặp lại.\nHave a nice day. | Chúc ngày tốt lành.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Trio").getByRole("button", { name: "Học", exact: true }).click();
  await gradeOk(page, 3);
  await expect(page.getByTestId("speaking-summary")).toContainText("Bạn nói đúng 2/2 câu", { timeout: 30_000 });
  await expect(page.getByTestId("speaking-feedback")).toContainText("Không nghe thấy gì");
});

test("speaking mode needs consent without on-device recognition, asks for the microphone, and stays off when it is refused", async ({ page }) => {
  await speakingSetup(page, [], "unavailable");
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await expect(page.getByLabel("Bật chế độ nói")).toBeDisabled();
  await page.getByLabel(/Tôi đồng ý để trình duyệt gửi âm thanh/).check();
  await expect(page.getByLabel("Bật chế độ nói")).toBeEnabled();

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("denied", "NotAllowedError"); };
  });
  await page.getByLabel("Bật chế độ nói").click();
  await expect(page.getByText(/Chưa có quyền dùng micro/)).toBeVisible();
  await expect(page.getByLabel("Bật chế độ nói")).not.toBeChecked();
});

test("speaking mode is hidden when the browser has no speech recognition", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page, { recognition: "none" });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
  await expect(page.getByLabel("Bật chế độ nói")).toHaveCount(0);
});

test("offline: tabs still switch, lessons still load and play", async ({ page, context }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "Offline", "One. | Một.");
  await save(page).click();
  // wait until the service worker controls the page and has finished its offline copy
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(async () => Boolean(navigator.serviceWorker.controller) && (await caches.keys()).length > 0)).toBe(true);
  await page.waitForTimeout(1500);

  await page.goto("/");
  await context.setOffline(true);
  // a cold start without network, like opening the installed app on a train
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Học" })).toBeVisible();
  await expect(page.getByText(/Đang ngoại tuyến/)).toBeVisible();
  for (const [tab, heading] of [["Thư viện", "Thư viện"], ["Cài đặt", "Cài đặt"], ["Nhập", "Thêm bài"], ["Học", "Học"], ["Thư viện", "Thư viện"]] as const) {
    await gotoTab(page, tab);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await expect(page.getByTestId("lesson-Offline")).toBeVisible();
  await page.getByTestId("lesson-Offline").getByRole("button", { name: "Học", exact: true }).click();
  await gradeOk(page, 1);
  await expect(page.getByRole("dialog").getByText("Xong rồi")).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
});

test("offline copy heals after a deploy, so a page never pairs old HTML with missing files", async ({ page, context }) => {
  await stubBrowser(page);
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  // what an older install looked like: the settings HTML points at a file that is not stored
  await page.evaluate(async () => {
    const cache = await caches.open("kwantalk-shell-v1");
    await cache.put("/settings", new Response('<html><body><h1>STALE</h1><script src="/_next/static/chunks/gone-from-an-old-build.js"></script></body></html>', { headers: { "content-type": "text/html" } }));
  });
  await page.reload();
  await expect.poll(() => page.evaluate(async () => (await (await caches.open("kwantalk-shell-v1")).match("/settings"))?.text() ?? ""), { timeout: 15_000 }).not.toContain("STALE");
  const missing = await page.evaluate(async () => {
    const cache = await caches.open("kwantalk-shell-v1");
    const html = await (await cache.match("/settings"))!.text();
    const assets = [...html.matchAll(/["'(](\/_next\/static\/[^"'()\s\\]+)/g)].map((match) => match[1]);
    const absent = [];
    for (const asset of new Set(assets)) if (!(await cache.match(asset))) absent.push(asset);
    return absent;
  });
  expect(missing).toEqual([]);

  await context.setOffline(true);
  await page.reload();
  await gotoTab(page, "Cài đặt");
  await expect(page.getByRole("heading", { level: 1, name: "Cài đặt" })).toBeVisible();
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
  // a page that was never stored gets the offline notice, not another page's screen
  await page.goto("/not-a-kwankii-page").catch(() => undefined);
  await expect(page.getByText("Bạn đang ngoại tuyến")).toBeVisible();
  await context.setOffline(false);
});

/** Audio elements that report what they played; cloud clips play as blob: URLs. */
async function stubAudioLog(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__audioPlays = 0;
    class FakeAudio {
      onended: (() => void) | null = null; onerror: (() => void) | null = null; playbackRate = 1; loop = false;
      constructor(public src: string) {}
      play() { if (this.src.startsWith("blob:") && !this.loop) (w.__audioPlays as number) += 1; setTimeout(() => this.onended?.(), 10); return Promise.resolve(); }
      pause() {}
    }
    w.Audio = FakeAudio;
  });
}

async function fakeWorker(target: Page | import("@playwright/test").BrowserContext, calls: string[]) {
  await target.route("https://voice.test/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith("/health")) return route.fulfill({ status: 200, headers: cors, body: "{}" });
    calls.push((request.postDataJSON() as { text: string; speaker: string }).speaker);
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "audio/mpeg" }, body: "MP3-BYTES" });
  });
}

test("a phone without a Worker plays stored voice from a zip, even offline, with the desktop's voice choice", async ({ page, browser }, testInfo) => {
  // desktop: Worker set up, Luna chosen, the lesson fetched ahead and exported with its voice
  await stubBrowser(page);
  await stubAudioLog(page);
  const desktopCalls: string[] = [];
  await fakeWorker(page, desktopCalls);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ Worker").fill("https://voice.test");
  await page.getByLabel("App key").fill("secret-key");
  await page.getByLabel("Bật giọng đám mây").check();
  await page.getByLabel("Giọng tiếng Anh").selectOption({ label: "Luna (đám mây) (en-US)" });
  await setPauseScale(page, "0.1");
  await createLesson(page, "Trip", "Good morning. | Chào buổi sáng.\nSee you soon. | Hẹn gặp lại.");
  await save(page).click();
  // the draft preview may have cached the sentences already; clear the store for a clean count
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await expect(page.getByTestId("voice-store")).toContainText(/Đã lưu \d+ câu/, { timeout: 10_000 });
  if (!(await page.getByTestId("voice-store").innerText()).includes("Đã lưu 0 câu")) {
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Xóa bộ nhớ giọng" }).click();
    await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  }
  desktopCalls.length = 0;
  await gotoTab(page, "Thư viện");
  await openLessonMenu(page.getByTestId("lesson-Trip"));
  await page.getByTestId("lesson-Trip").getByRole("button", { name: "Tải giọng cho cả bài" }).click();
  await expect(page.getByText(/Đã tải 2 câu/)).toBeVisible();
  expect(desktopCalls).toEqual(["luna", "luna"]);
  await gotoTab(page, "Cài đặt");
  await page.getByLabel("Kèm giọng đám mây đã lưu").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Xuất bài và tiến độ" }).click()]);
  const zipPath = testInfo.outputPath("trip.zip");
  await download.saveAs(zipPath);

  // phone: a fresh browser with no Worker settings at all
  const phone = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const mobile = await phone.newPage();
  await stubBrowser(mobile);
  await stubAudioLog(mobile);
  const phoneCalls: string[] = [];
  await fakeWorker(phone, phoneCalls);
  await mobile.goto("/settings");
  await mobile.waitForLoadState("networkidle");
  await mobile.getByTestId("import-file").setInputFiles(zipPath);
  await expect(mobile.getByText(/Kèm 0 bản ghi và 2 câu giọng đám mây/)).toBeVisible();

  await mobile.goto("/settings");
  await mobile.waitForLoadState("networkidle");
  await expect(mobile.getByLabel("Giọng tiếng Anh")).toHaveValue("cloud:luna", { timeout: 10_000 });
  await expect(mobile.getByLabel("Bật giọng đám mây")).not.toBeChecked();
  await setPauseScale(mobile, "0.1");

  await phone.setOffline(true);
  await gotoTab(mobile, "Thư viện");
  await mobile.getByTestId("lesson-Trip").getByRole("button", { name: "Học", exact: true }).click();
  await gradeOk(mobile, 2);
  await expect(mobile.getByRole("dialog").getByText("Xong rồi")).toBeVisible({ timeout: 15_000 });
  // 2 sentences x 2 English repeats, all from stored clips; the browser voice only spoke Vietnamese
  expect(await mobile.evaluate(() => (window as unknown as { __audioPlays: number }).__audioPlays)).toBe(4);
  expect((await spoken(mobile)).filter((line) => line.startsWith("en-US"))).toEqual([]);
  expect(phoneCalls).toEqual([]);
  await expect(mobile.getByText(/Giọng đám mây lỗi/)).toHaveCount(0);

  // a sentence that is not stored falls back to the browser voice without a warning
  await mobile.getByRole("dialog").getByRole("button", { name: "Về trang Học" }).click();
  await gotoTab(mobile, "Cài đặt");
  await mobile.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(async () => (await spoken(mobile)).filter((line) => line.startsWith("en-US")).length).toBe(1);
  await expect(mobile.getByText(/Giọng đám mây lỗi/)).toHaveCount(0);
  await phone.close();
});

test("the Worker moves to a phone through a QR link, after asking, and the secret leaves the address bar", async ({ page, browser }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Chuyển sang điện thoại bằng mã QR" }).click();
  await expect(page.getByText(/Nhập địa chỉ Worker và app key trước/)).toBeVisible();
  await page.getByLabel("Địa chỉ Worker").fill("https://voice.test");
  await page.getByLabel("App key").fill("secret-key");
  await page.getByRole("button", { name: "Chuyển sang điện thoại bằng mã QR" }).click();
  await expect(page.getByTestId("cloud-qr").locator("svg")).toBeVisible();
  await page.getByRole("button", { name: "Ẩn mã QR" }).click();
  await expect(page.getByTestId("cloud-qr")).toHaveCount(0);

  const fragment = Buffer.from(JSON.stringify({ u: "https://voice.test", k: "secret-key" })).toString("base64url");
  const phone = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const mobile = await phone.newPage();
  await stubBrowser(mobile);

  mobile.once("dialog", (dialog) => dialog.dismiss());
  await mobile.goto(`/settings#cloud=${fragment}`);
  await expect.poll(() => mobile.evaluate(() => window.location.hash)).toBe("");
  await expect(mobile.getByLabel("Địa chỉ Worker")).toHaveValue("");

  mobile.once("dialog", (dialog) => dialog.accept());
  await mobile.goto("/");
  await mobile.goto(`/settings#cloud=${fragment}`);
  await expect(mobile.getByLabel("Địa chỉ Worker")).toHaveValue("https://voice.test");
  await expect(mobile.getByLabel("App key")).toHaveValue("secret-key");
  await expect(mobile.getByLabel("Bật giọng đám mây")).toBeChecked();
  expect(await mobile.evaluate(() => window.location.href)).not.toContain("secret");

  // a broken link is ignored
  await mobile.goto("/");
  await mobile.goto("/settings#cloud=not-base64-json");
  await expect.poll(() => mobile.evaluate(() => window.location.hash)).toBe("");
  await phone.close();
});

async function markDifficult(page: Page, title: string, count: number) {
  await page.evaluate(({ t, n }) => {
    const key = "pimsleur.custom-lessons.v1";
    const store = JSON.parse(localStorage.getItem(key) ?? "{}") as { lessons: { title: string; pairs: { difficult: boolean }[] }[] };
    const lesson = store.lessons.find((item) => item.title === t);
    if (lesson) lesson.pairs.forEach((pair, index) => { if (index < n) pair.difficult = true; });
    localStorage.setItem(key, JSON.stringify(store));
  }, { t: title, n: count });
  await page.reload();
  await gotoTab(page, "Thư viện");
}

const storedPairs = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem("pimsleur.custom-lessons.v1") ?? "{}") as { lessons: { sample?: boolean; pairs: { english: string; review?: { step: number; due: number }; stats?: { attempts: number } }[] }[] }).lessons.filter((lesson) => !lesson.sample).flatMap((lesson) => lesson.pairs));

test("practice with speaking mode: retries, model answer, schedule, and the queue comes back when due", async ({ page }) => {
  // first sentence: wrong, then right; second: wrong three times
  await speakingSetup(page, ["good evening", "good morning", "see", "see me", "you soon see"]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Bật chế độ nói").check();
  await createLesson(page, "Daily", "Good morning. | Chào buổi sáng.\nSee you soon. | Hẹn gặp lại.\nThank you. | Cảm ơn.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Daily", 2);
  await expect(page.getByText("2 câu bạn thấy chưa ổn")).toBeVisible();

  await gotoTab(page, "Học");
  await expect(page.getByTestId("hard-count")).toHaveText("Ôn 2 câu khó");
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });
  await expect(session.getByText("Chào buổi sáng.")).toBeVisible();
  await expect(session.getByTestId("practice-feedback")).toContainText("✓ Máy nghe đúng", { timeout: 15_000 });
  await expect(session.getByText("Hẹn gặp lại.")).toBeVisible({ timeout: 10_000 });
  await expect(session.getByTestId("practice-feedback")).toContainText("lần 3/3", { timeout: 15_000 });
  await expect(session.getByTestId("practice-summary")).toHaveText("Đã ôn 2 câu · đúng 1", { timeout: 15_000 });

  // the model answer was spoken after each sentence
  const english = (await spoken(page)).filter((line) => line.startsWith("en-US"));
  expect(english).toEqual(["en-US:Good morning.", "en-US:See you soon."]);
  const pairs = await storedPairs(page);
  const now = Date.now();
  expect(pairs[0].review?.step).toBe(1);
  expect(pairs[0].stats?.attempts).toBe(2);
  expect(pairs[1].stats?.attempts).toBe(3);
  expect(pairs[0].review!.due).toBeGreaterThan(now + 55 * 60_000);
  expect(pairs[0].review!.due).toBeLessThan(now + 65 * 60_000);
  expect(pairs[1].review!.due).toBeGreaterThan(now);
  expect(pairs[1].review!.due).toBeLessThan(now + 11 * 60_000);
  expect(pairs[2].review).toBeUndefined();

  await session.getByRole("button", { name: "Xong" }).click();
  await gotoTab(page, "Học");
  await expect(page.getByTestId("hard-count")).toHaveText("Ôn 1 câu khó");

  await page.clock.setFixedTime(now + 2 * 3600_000);
  await page.reload();
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  await expect(page.getByRole("dialog", { name: "Ôn tập" }).getByText("Hẹn gặp lại.")).toBeVisible();
});

test("practice without speaking mode: reveal, hear the model, and grade yourself", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Self", "Good night. | Chúc ngủ ngon.\nWelcome. | Chào mừng.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Self", 2);
  await gotoTab(page, "Học");
  await expect(page.getByTestId("hard-count")).toHaveText("Ôn 2 câu khó");
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });

  await expect(session.getByText("Chúc ngủ ngon.")).toBeVisible();
  await expect(session.getByText("Good night.")).toHaveCount(0);
  await session.getByRole("button", { name: "Xem đáp án" }).click();
  await expect(session.getByText("Good night.")).toBeVisible();
  await expect.poll(async () => (await spoken(page)).includes("en-US:Good night.")).toBe(true);
  await session.getByRole("button", { name: "Ổn", exact: true }).click();

  await expect(session.getByText("Chào mừng.")).toBeVisible();
  await session.getByRole("button", { name: "Xem đáp án" }).click();
  await session.getByRole("button", { name: "Chưa ổn" }).click();
  await expect(session.getByTestId("practice-summary")).toHaveText("Đã ôn 2 câu · đúng 1");
  const pairs = await storedPairs(page);
  expect(pairs.map((pair) => pair.review?.step)).toEqual([1, 0]);
  expect(pairs.every((pair) => pair.stats === undefined)).toBe(true);

  // marking a scheduled sentence difficult again puts it straight back in the queue
  await session.getByRole("button", { name: "Xong" }).click();
  await page.evaluate(() => {
    const key = "pimsleur.custom-lessons.v1";
    const store = JSON.parse(localStorage.getItem(key) ?? "{}") as { lessons: { title: string; pairs: { difficult: boolean; review?: unknown }[] }[] };
    const lesson = store.lessons.find((item) => item.title === "Self");
    if (lesson) {
      lesson.pairs[0].difficult = true;
      delete lesson.pairs[0].review;
    }
    localStorage.setItem(key, JSON.stringify(store));
  });
  await page.reload();
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  await expect(page.getByRole("dialog", { name: "Ôn tập" }).getByText("Chúc ngủ ngon.")).toBeVisible();
});

type FeedState = { items: object[]; etag: string; status: number; requests: { auth: string; ifNoneMatch: string | null }[] };

async function fakeFeed(page: Page, state: FeedState) {
  await page.route("https://feed.test/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "etag, last-modified" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const headers = request.headers();
    state.requests.push({ auth: headers["authorization"] ?? "", ifNoneMatch: headers["if-none-match"] ?? null });
    if (state.status !== 200) return route.fulfill({ status: state.status, headers: cors, body: "{}" });
    if (headers["if-none-match"] === state.etag) return route.fulfill({ status: 304, headers: { ...cors, etag: state.etag } });
    return route.fulfill({
      status: 200,
      headers: { ...cors, "content-type": "application/feed+json", etag: state.etag, "last-modified": "Fri, 04 Dec 2026 10:00:00 GMT" },
      body: JSON.stringify({ version: "https://jsonfeed.org/version/1.1", title: "JP Tutor", items: state.items }),
    });
  });
}

const feedItem = (id: string, title: string, sentences: { en: string; vi: string }[]) => ({
  id, title, url: `https://youtu.be/${id}`, date_published: "2026-12-03T10:00:00Z", _kwankii: { version: 1, lang: "en", sentences },
});

test("feed: add a source from a link, import lessons by choice, never twice, and survive 304, offline and a revoked token", async ({ page, context }) => {
  await stubBrowser(page);
  const state: FeedState = {
    etag: '"v1"', status: 200, requests: [],
    items: [
      feedItem("job-1", "Meta launches an AI helper", [{ en: "Meta is launching an assistant.", vi: "Meta đang ra mắt một trợ lý." }, { en: "It can manage email.", vi: "Nó có thể quản lý email." }]),
      feedItem("job-2", "A day in London", [{ en: "I live in London.", vi: "Tôi sống ở London." }]),
      { id: "bad", title: "No sentences", _kwankii: { sentences: [] } },
    ],
  };
  await fakeFeed(page, state);

  // the link carries address and token in the fragment: refused first, nothing saved, fragment erased
  const fragment = Buffer.from(JSON.stringify({ u: "https://feed.test", t: "feed-token" })).toString("base64url");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.goto(`/settings#feed=${fragment}`);
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");
  await expect(page.getByTestId("feed-setting")).toHaveCount(0);

  await page.goto("/");
  page.once("dialog", (dialog) => dialog.accept());
  await page.goto(`/settings#feed=${fragment}`);
  await openAdvanced(page);
  await expect(page.getByTestId("feed-setting")).toContainText("feed.test");
  expect(await page.evaluate(() => window.location.href)).not.toContain("feed-token");

  // Thêm bài → Cách khác lists the lessons that are valid, newest source data, and sends the token
  await gotoTab(page, "Nhập");
  await openMoreWays(page);
  await expect(page.getByTestId("feed-item-job-1")).toBeVisible();
  await expect(page.getByTestId("feed-item-job-2")).toBeVisible();
  await expect(page.getByTestId("feed-item-bad")).toHaveCount(0);
  expect(state.requests[0]).toEqual({ auth: "Bearer feed-token", ifNoneMatch: null });

  // importing one makes an ordinary lesson with its sentence pairs
  await page.getByTestId("feed-item-job-1").getByRole("button", { name: "Thêm vào thư viện" }).click();
  await expect(page.getByTestId("feed-item-job-1")).toHaveCount(0);
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("2 bài", { exact: true })).toBeVisible();
  const lesson = page.getByTestId("lesson-Meta launches an AI helper");
  await openLessonMenu(lesson);
  await lesson.getByRole("button", { name: "Sửa bài", exact: true }).click();
  await expect(lesson.getByLabel("Sửa câu Việt 2")).toHaveValue("Nó có thể quản lý email.");
  await expect(page.getByTestId("feed-item-job-1")).toHaveCount(0);

  // deleting the lesson does not bring the feed item back, even after a refresh
  await openLessonMenu(lesson);
  await lesson.getByRole("button", { name: "Xóa bài", exact: true }).click();
  await lesson.getByRole("button", { name: "Xóa bài này" }).click();
  await gotoTab(page, "Nhập");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Làm mới" }).click();
  await expect.poll(() => state.requests.length).toBeGreaterThan(1);
  await expect(page.getByTestId("feed-item-job-1")).toHaveCount(0);
  // the second request was conditional and answered with 304
  expect(state.requests[state.requests.length - 1].ifNoneMatch).toBe('"v1"');

  // a new item appears after the feed changes
  state.etag = '"v2"';
  state.items.unshift(feedItem("job-3", "Cooking pasta", [{ en: "Boil the water.", vi: "Đun sôi nước." }]));
  await page.getByRole("button", { name: "Làm mới" }).click();
  await expect(page.getByTestId("feed-item-job-3")).toBeVisible();

  // import all
  await page.getByRole("button", { name: /Thêm tất cả \(2\)/ }).click();
  await expect(page.getByText(/Bạn đã thêm hết/)).toBeVisible();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("3 bài", { exact: true })).toBeVisible();
  await gotoTab(page, "Nhập");
  await openMoreWays(page);

  // offline: cached state stays, with a calm message and no error page
  await context.setOffline(true);
  await page.getByRole("button", { name: "Làm mới" }).click();
  await expect(page.getByText(/hiện các bài đã tải lần trước/)).toBeVisible();
  await expect(page.getByTestId("feed-item-job-3")).toHaveCount(0); // already imported, nothing new to show
  await context.setOffline(false);

  // server down, then a revoked token
  state.status = 503;
  await page.getByRole("button", { name: "Làm mới" }).click();
  await expect(page.getByText(/Chưa kết nối được JP Tutor/)).toBeVisible();
  state.status = 401;
  await page.getByRole("button", { name: "Làm mới" }).click();
  await expect(page.getByText(/Mã truy cập không còn dùng được/)).toBeVisible();
});

test("feed: imported lessons keep their source in a backup, so a restore does not offer them again", async ({ page }, testInfo) => {
  await stubBrowser(page);
  const state: FeedState = { etag: '"v1"', status: 200, requests: [], items: [feedItem("job-9", "Backup me", [{ en: "Hello again.", vi: "Chào lại." }])] };
  await fakeFeed(page, state);
  const fragment = Buffer.from(JSON.stringify({ u: "https://feed.test", t: "feed-token" })).toString("base64url");
  page.once("dialog", (dialog) => dialog.accept());
  await page.goto(`/settings#feed=${fragment}`);
  await gotoTab(page, "Nhập");
  await openMoreWays(page);
  await page.getByTestId("feed-item-job-9").getByRole("button", { name: "Thêm vào thư viện" }).click();
  await gotoTab(page, "Cài đặt");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Xuất bài và tiến độ" }).click()]);
  const backup = testInfo.outputPath("feed-backup.json");
  await download.saveAs(backup);
  const restored = JSON.parse(readFileSync(backup, "utf8")) as { lessons: { source?: unknown }[] };
  expect(restored.lessons.find((lesson) => lesson.source)?.source).toEqual({ feed: "feed:feed.test", item: "job-9" });

  // a fresh browser that has the source but not the imported list: the restored lesson hides the item
  await page.evaluate(() => localStorage.removeItem("kwankii.feeds.imported.v1"));
  await page.evaluate(() => localStorage.removeItem("pimsleur.custom-lessons.v1"));
  await page.reload();
  await gotoTab(page, "Nhập");
  await openMoreWays(page);
  await expect(page.getByTestId("feed-item-job-9")).toBeVisible();
  await gotoTab(page, "Cài đặt");
  await page.getByTestId("import-file").setInputFiles(backup);
  await expect(page.getByText(/Đã nhập 2 bài/)).toBeVisible();
  await gotoTab(page, "Nhập");
  await openMoreWays(page);
  await expect(page.getByTestId("feed-item-job-9")).toHaveCount(0);
});

/** A fake Screen Wake Lock that counts requests and lets the test drop the lock like a hidden tab would. */
async function stubWakeLock(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const locks: { released: boolean; listeners: (() => void)[] }[] = [];
    w.__locks = locks;
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request: async () => {
          const lock = { released: false, listeners: [] as (() => void)[] };
          locks.push(lock);
          return {
            addEventListener: (_: string, listener: () => void) => lock.listeners.push(listener),
            release: async () => {
              lock.released = true;
              lock.listeners.forEach((listener) => listener());
            },
          };
        },
      },
    });
  });
}

const lockState = (page: Page) =>
  page.evaluate(() => (window as unknown as { __locks: { released: boolean }[] }).__locks.map((lock) => (lock.released ? "released" : "held")));

test("the screen stays on while a lesson plays, is let go afterwards, comes back with the tab, and can be turned off", async ({ page }) => {
  await stubBrowser(page);
  await stubWakeLock(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "1");
  await createLesson(page, "Awake", "One. | Một.\nTwo. | Hai.\nThree. | Ba.");
  await save(page).click();
  expect(await lockState(page)).toEqual([]);

  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Awake").getByRole("button", { name: "Học", exact: true }).click();
  await expect.poll(() => lockState(page)).toEqual(["held"]);

  // the browser drops the lock when the tab is hidden; coming back takes it again
  await page.evaluate(async () => {
    const w = window as unknown as { __locks: { released: boolean; listeners: (() => void)[] }[] };
    w.__locks[0].released = true;
    w.__locks[0].listeners.forEach((listener) => listener());
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => lockState(page)).toEqual(["released", "held"]);

  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await expect.poll(() => lockState(page)).toEqual(["released", "released"]);

  // turned off in Settings: no new lock
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByLabel("Giữ màn hình sáng khi đang học").uncheck();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Awake").getByRole("button", { name: /Tiếp tục|Học|Học lại/ }).click();
  await page.waitForTimeout(500);
  expect((await lockState(page)).length).toBe(2);
});

test("the screen stays on during practice and recording, sharing one lock", async ({ page }) => {
  await speakingSetup(page, []);
  await stubWakeLock(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Hold", "Good night. | Chúc ngủ ngon.");
  await save(page).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Hold", 1);
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  await expect.poll(() => lockState(page)).toEqual(["held"]);
  await page.getByRole("dialog", { name: "Ôn tập" }).getByRole("button", { name: "Đóng ôn tập" }).click();
  await expect.poll(() => lockState(page)).toEqual(["released"]);

  await gotoTab(page, "Nhập");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm từ tab" }).click();
  await expect.poll(() => lockState(page)).toEqual(["released", "held"]);
  await page.getByRole("button", { name: /^Dừng/ }).click();
  await expect.poll(() => lockState(page)).toEqual(["released", "released"]);
});

// Pasted from a real JP Tutor Discord message: a heading, then English and Vietnamese run together.
const DISCORD_PASTE = readFileSync(join(__dirname, "fixtures", "discord-paste.txt"), "utf8").trim();

type ReviewState = { calls: { lines: { id: number; en: string; vi: string }[]; langs?: { practice: string; meaning: string; reason: string } }[]; status: number; results: unknown[]; byEn?: Record<string, unknown> };

/** A fake Worker that answers the AI review route from `state`. */
async function fakeReviewWorker(page: Page, state: ReviewState) {
  await page.route("https://voice.test/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith("/health")) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ok: true, features: ["tts", "ai-review"] }) });
    if (request.url().endsWith("/ai/review")) {
      const call = request.postDataJSON() as ReviewState["calls"][number];
      state.calls.push(call);
      if (state.status !== 200) return route.fulfill({ status: state.status, headers: cors, body: "{}" });
      const mapped = call.lines.length === 1 ? state.byEn?.[call.lines[0].en] : undefined;
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ results: mapped ? [mapped] : state.results }) });
    }
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "audio/mpeg" }, body: "MP3" });
  });
}

async function turnOnCloud(page: Page) {
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ Worker").fill("https://voice.test");
  await page.getByLabel("App key").fill("secret-key");
  await page.getByLabel("Bật giọng đám mây").check();
}

test("pasting the Discord lesson is split and cleaned by rules alone, with no AI button when the cloud voice is off", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill(DISCORD_PASTE);
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await page.locator("#lesson-title").fill("Breakfast");

  await expect(page.getByTestId("clean-note")).toContainText("tách 10 dòng");
  await expect(page.getByTestId("clean-note")).toContainText("bỏ 1 dòng tiêu đề");
  await expect(page.getByTestId("clean-note")).toContainText("Các câu nổi bật");
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("And you might soon be hungry as well because we're going to talk about breakfast.");
  await expect(page.getByLabel("Nghĩa tiếng Việt 1", { exact: true })).toHaveValue("Và bạn có thể sẽ sớm thấy đói vì chúng ta chuẩn bị nói về bữa sáng.");
  await expect(page.getByLabel("Nghĩa tiếng Việt 6", { exact: true })).toHaveValue("Trao đổi chất là từ chỉ các quá trình hóa học trong cơ thể bạn.");
  await expect(page.getByLabel(/^Câu tiếng Anh \d+$/)).toHaveCount(10);
  await expect(save(page)).toBeEnabled();
  // the pasted text now shows what was read, so line numbers in messages match what the learner sees
  expect((await page.getByLabel("Câu cần học").inputValue()).split("\n")).toHaveLength(10);
  await expect(page.getByRole("button", { name: "Trau chuốt" })).toHaveCount(0);
});

test("AI review shows suggestions only for lines that need a fix, applied or kept one by one, and never changes anything by itself", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  const state: ReviewState = {
    calls: [], status: 200, results: [],
    byEn: {
      "Good morning.": { id: 0, ok: true },
      "I very hungry.": { id: 0, ok: false, en: "I am very hungry.", vi: "Tôi rất đói.", reason: "Sai ngữ pháp tiếng Anh." },
      "Key sentences": { id: 0, ok: false, en: "", vi: "", reason: "Đây là tiêu đề, không phải câu." },
      "Good night.": { id: 0, ok: false, en: "", vi: "Chúc ngủ ngon.", reason: "Thiếu bản dịch." },
      "Welcome.": { id: 0, ok: false, en: "Welcome.", vi: "Chào mừng.", reason: "Bản dịch sai nghĩa." },
    },
  };
  await fakeReviewWorker(page, state);
  await turnOnCloud(page);
  await createLesson(page, "Review", "Good morning. | Chào buổi sáng.\nI very hungry. | Tôi rất đói.\nKey sentences | Câu chính\nGood night.\nWelcome. | Tạm biệt.");
  await expect(page.getByRole("button", { name: "Trau chuốt" })).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Nhờ AI kiểm tra" })).toHaveCount(0);

  // a fine line gets no suggestion
  await page.getByRole("button", { name: "Trau chuốt" }).first().click();
  await expect(page.getByTestId("review-note")).toContainText("không thấy gì cần sửa");
  await expect(page.getByTestId(/^suggestion-/)).toHaveCount(0);

  // the second line's suggestion appears beside it and changes nothing yet
  await page.getByRole("button", { name: "Trau chuốt" }).nth(1).click();
  await expect.poll(() => state.calls.length).toBe(2);
  expect(state.calls[1].lines).toEqual([{ id: 0, en: "I very hungry.", vi: "Tôi rất đói." }]);
  await expect(page.getByLabel("Câu tiếng Anh 2")).toHaveValue("I very hungry.");

  // apply one
  await expect(page.getByTestId("suggestion-2")).toContainText("Sai ngữ pháp");
  await expect(page.getByTestId("suggestion-2")).toContainText("EN: I am very hungry.");
  await page.getByTestId("suggestion-2").getByRole("button", { name: "Dùng gợi ý" }).click();
  await expect(page.getByLabel("Câu tiếng Anh 2")).toHaveValue("I am very hungry.");
  await expect(page.getByTestId("suggestion-2")).toHaveCount(0);

  // keep one as it is
  await page.getByRole("button", { name: "Trau chuốt" }).nth(4).click();
  await page.getByTestId("suggestion-5").getByRole("button", { name: "Giữ nguyên" }).click();
  await expect(page.getByLabel("Nghĩa tiếng Việt 5")).toHaveValue("Tạm biệt.");
  await expect(page.getByTestId("suggestion-5")).toHaveCount(0);

  // a line that is not a sentence is dropped only when the learner says so; the missing translation is filled in
  await page.getByRole("button", { name: "Trau chuốt" }).nth(2).click();
  await expect(page.getByTestId("suggestion-3")).toContainText("không phải một câu học");
  await page.getByRole("button", { name: "Trau chuốt" }).nth(3).click();
  await expect(page.getByTestId("suggestion-4")).toContainText("VI: Chúc ngủ ngon.");
  await page.getByRole("button", { name: /Dùng tất cả gợi ý \(2\)/ }).click();
  await expect(page.getByLabel(/^Câu tiếng Anh \d+$/)).toHaveCount(4);
  await expect(page.getByLabel("Câu tiếng Anh 3")).toHaveValue("Good night.");
  await expect(page.getByLabel("Nghĩa tiếng Việt 3")).toHaveValue("Chúc ngủ ngon.");
  await expect(save(page)).toBeEnabled();
});

test("AI review explains each way it can fail, and stays available when the cloud voice is off but the Worker offers it", async ({ page }) => {
  await stubBrowser(page);
  const state: ReviewState = { calls: [], status: 404, results: [] };
  await fakeReviewWorker(page, state);
  await turnOnCloud(page);
  await createLesson(page, "Fail", "Good morning. | Chào buổi sáng.");
  const polish = () => page.getByRole("button", { name: "Trau chuốt" }).first().click();

  await polish();
  await expect(page.getByTestId("review-note")).toContainText("cần cập nhật");
  state.status = 429;
  await polish();
  await expect(page.getByTestId("review-note")).toContainText("Hết hạn mức AI");
  state.status = 401;
  await polish();
  await expect(page.getByTestId("review-note")).toContainText("App key không đúng");
  state.status = 502;
  await polish();
  await expect(page.getByTestId("review-note")).toContainText("chưa kiểm tra được");
  state.status = 200;
  state.results = [{ id: 0, ok: true }];
  await polish();
  await expect(page.getByTestId("review-note")).toContainText("không thấy gì cần sửa");

  // a bad answer is ignored: ids that were not sent, and fields of the wrong kind
  state.results = [{ id: 9, ok: false, en: "x" }, { id: 0, ok: "no" }, "junk"];
  await polish();
  await expect(page.getByTestId("review-note")).toContainText("không thấy gì cần sửa");
  await expect(page.getByTestId(/^suggestion-/)).toHaveCount(0);

  // turn the cloud voice off: the button stays, because the Worker still offers the review (ADR 0013 as amended)
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByLabel("Bật giọng đám mây").uncheck();
  await gotoTab(page, "Nhập");
  await page.getByLabel("Câu cần học").fill("Good morning. | Chào buổi sáng.");
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await page.locator("#lesson-title").fill("Again");
  await expect(page.getByRole("button", { name: "Trau chuốt" })).toBeVisible();
});

test("preview rows delete a sentence and polish one with AI, even with the cloud voice off", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  const state: ReviewState = {
    calls: [], status: 200,
    results: [{ id: 0, ok: false, en: "I am very hungry.", vi: "Tôi rất đói.", reason: "Sai ngữ pháp." }],
  };
  await fakeReviewWorker(page, state);
  await turnOnCloud(page);
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByLabel("Bật giọng đám mây").uncheck();

  await gotoTab(page, "Nhập");
  await page.getByLabel("Câu cần học").fill("I very hungry. | Tôi rất đói.\nGood night. | Chúc ngủ ngon.");
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await page.locator("#lesson-title").fill("Polish rows");

  await page.getByRole("button", { name: "Trau chuốt" }).first().click();
  await expect(page.getByTestId("suggestion-1")).toContainText("Sai ngữ pháp");
  expect(state.calls).toHaveLength(1);
  expect(state.calls[0].lines).toEqual([{ id: 0, en: "I very hungry.", vi: "Tôi rất đói." }]);
  expect(state.calls[0].langs).toEqual({ practice: "en", meaning: "vi", reason: "vi" });
  await page.getByTestId("suggestion-1").getByRole("button", { name: "Dùng gợi ý" }).click();
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("I am very hungry.");

  await page.getByRole("button", { name: "Xóa câu 2" }).click();
  await expect(page.getByLabel(/^Câu tiếng Anh \d+$/)).toHaveCount(1);
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("I am very hungry.");
});

async function seedTwoLessons(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [
        {
          id: "coffee", title: "Cà phê sáng", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: false,
          pairs: [{ id: "coffee-1", english: "I would like a cup of coffee.", vietnamese: "Tôi muốn một tách cà phê.", difficult: false }],
        },
        {
          id: "travel", title: "Du lịch", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: false,
          pairs: [{ id: "travel-1", english: "Where is the station?", vietnamese: "Nhà ga ở đâu?", difficult: false }],
        },
      ],
    }));
  });
}

test("lesson cards keep the primaries on the card and the rest in the overflow menu, with a source badge", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");

  const card = page.getByTestId("lesson-Bài mẫu");
  // PO-M3: the sample card's title already says "Bài mẫu", so the source is not repeated as a pill or line.
  await expect(card.getByText("Bài mẫu", { exact: true })).toHaveCount(1);
  await expect(card.locator(".lib-source-pill")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Học", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Mở trình phát" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Sửa bài", exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Xóa bài" })).toHaveCount(0);

  await openLessonMenu(card);
  await expect(card.getByRole("button", { name: "Sửa bài", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Quản lý nhãn" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Mở trình phát" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Xóa bài", exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Nghe bản gốc" })).toHaveCount(0);

  // Escape closes the menu and returns focus to its button
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "Sửa bài", exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Tùy chọn khác" })).toBeFocused();

  await openLessonMenu(card);
  await card.getByRole("button", { name: "Sửa bài", exact: true }).click();
  await expect(card.getByLabel("Sửa câu Anh 1")).toBeVisible();
});

test("source filters, sorting and tag chips narrow the library", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  const pair = (id: string, en: string, vi: string) => ({ id, english: en, vietnamese: vi, difficult: false });
  await page.addInitScript((lessons) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  }, [
    { id: "done1", title: "Done lesson", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 1, completed: true, tags: ["UAT"], pairs: [pair("done1-1", "One.", "Một."), pair("done1-2", "Two.", "Hai.")] },
    { id: "alpha1", title: "Alpha lesson", createdAt: "2026-12-03T00:00:00.000Z", currentIndex: 1, completed: false, tags: ["Agile"], pairs: [pair("alpha1-1", "Three.", "Ba."), pair("alpha1-2", "Four.", "Bốn.")] },
    { id: "beta1", title: "Beta lesson", createdAt: "2026-12-02T00:00:00.000Z", currentIndex: 0, completed: false, tags: ["Agile"], pairs: [pair("beta1-1", "Five.", "Năm.")] },
  ]);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("lesson-Done lesson")).toBeVisible();

  await page.getByRole("button", { name: /Lọc bài/ }).click();
  await page.getByRole("radio", { name: "Đang học dở" }).click();
  await expect(page.getByTestId("lesson-Alpha lesson")).toBeVisible();
  await expect(page.getByTestId("lesson-Beta lesson")).toHaveCount(0);
  await expect(page.getByTestId("lesson-Done lesson")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Tất cả bài" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Lọc bài · Đang học dở/ })).toBeVisible();

  await page.getByRole("radio", { name: "Mọi nguồn" }).click();
  await expect(page.getByTestId("lesson-Done lesson")).toBeVisible();

  await page.getByLabel("Sắp xếp bài").selectOption("title");
  expect(await page.locator("article.card").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid"))))
    .toEqual(["lesson-Alpha lesson", "lesson-Bài mẫu", "lesson-Beta lesson", "lesson-Done lesson"]);
  await page.getByLabel("Sắp xếp bài").selectOption("saved");

  // a tag chip searches its tag; clicking it again clears the search
  await page.getByTestId("lesson-Alpha lesson").getByRole("button", { name: "Agile", exact: true }).click();
  await expect(page.getByLabel("Tìm bài")).toHaveValue("Agile");
  await expect(page.getByTestId("lesson-Beta lesson")).toBeVisible();
  await expect(page.getByTestId("lesson-Done lesson")).toHaveCount(0);
  await page.getByTestId("lesson-Alpha lesson").getByRole("button", { name: "Agile", exact: true }).click();
  await expect(page.getByLabel("Tìm bài")).toHaveValue("");
  await expect(page.getByTestId("lesson-Done lesson")).toBeVisible();
});

test("the last card clears the tab bar and the mini-player at a narrow width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await stubBrowser(page, { translator: false });
  const lessons = Array.from({ length: 8 }, (_, i) => ({
    id: `l${i + 1}`, title: `Lesson 0${i + 1}`, createdAt: `2026-12-0${i + 1}T00:00:00.000Z`, currentIndex: 0, completed: false,
    pairs: [{ id: `l${i + 1}-1`, english: `Sentence ${i + 1}.`, vietnamese: `Câu ${i + 1}.`, difficult: false }],
  }));
  await page.addInitScript((items) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: items }));
  }, lessons);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");

  const lastBottom = async () => {
    const boxes = await page.locator("article.card").last().boundingBox();
    return boxes ? boxes.y + boxes.height : Number.NaN;
  };
  const scrollToEnd = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  await scrollToEnd();
  const tabTop = (await page.locator(".tabbar").boundingBox())?.y ?? 0;
  await expect.poll(lastBottom).toBeLessThanOrEqual(tabTop + 1);

  // with the mini-player docked, the last card still ends above it
  await page.locator("article.card").first().getByRole("button", { name: "Học", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await expect(page.getByTestId("mini-player")).toBeVisible();
  await scrollToEnd();
  const miniTop = (await page.getByTestId("mini-player").boundingBox())?.y ?? 0;
  await expect.poll(lastBottom).toBeLessThanOrEqual(miniTop + 1);
});

test("library search finds lessons by title and content, without diacritics", async ({ page }) => {
  await stubBrowser(page);
  await seedTwoLessons(page);
  await page.goto("/my-lessons");

  await page.getByLabel("Tìm bài").fill("ca phe");
  await expect(page.getByTestId("lesson-Cà phê sáng")).toBeVisible();
  await expect(page.getByTestId("lesson-Du lịch")).toHaveCount(0);

  await page.getByLabel("Tìm bài").fill("nha ga");
  await expect(page.getByTestId("lesson-Du lịch")).toBeVisible();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toHaveCount(0);

  await page.getByLabel("Tìm bài").fill("không có bài này");
  await expect(page.getByText("Không tìm thấy bài phù hợp.")).toBeVisible();
  await expect(page.getByText("Thử chữ khác, hoặc xem lại tất cả bài.")).toBeVisible();
  const clear = page.getByRole("button", { name: "Xem tất cả bài" });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toBeVisible();
});

test("a tag added on the card is searchable and removable", async ({ page }) => {
  await stubBrowser(page);
  await seedTwoLessons(page);
  await page.goto("/my-lessons");

  const card = page.getByTestId("lesson-Du lịch");
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Quản lý nhãn" }).click();
  await card.getByLabel("Nhãn mới").fill("đi tàu");
  await card.getByLabel("Nhãn mới").press("Enter");
  await expect(card.getByRole("button", { name: "đi tàu", exact: true })).toBeVisible();

  await page.getByLabel("Tìm bài").fill("di tau");
  await expect(page.getByTestId("lesson-Du lịch")).toBeVisible();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toHaveCount(0);

  await page.getByLabel("Tìm bài").fill("");
  const again = page.getByTestId("lesson-Du lịch");
  await openLessonMenu(again);
  await again.getByRole("button", { name: "Quản lý nhãn" }).click();
  await again.getByRole("button", { name: "Xóa nhãn đi tàu" }).click();
  await expect(again.getByRole("button", { name: "đi tàu", exact: true })).toHaveCount(0);
});

test("vault chips filter the library by language pair when vaults are on", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [
        {
          id: "coffee", title: "Cà phê sáng", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: false,
          pairs: [{ id: "coffee-1", english: "I would like a cup of coffee.", vietnamese: "Tôi muốn một tách cà phê.", difficult: false }],
        },
        {
          id: "travel", title: "Du lịch", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: false, langPair: { practice: "ja", meaning: "vi" },
          pairs: [{ id: "travel-1", english: "駅はどこですか。", vietnamese: "Nhà ga ở đâu?", difficult: false }],
        },
      ],
    }));
  });
  await page.addInitScript(() => localStorage.setItem("kwankii.vaults.v1", JSON.stringify({ enabled: true })));
  await page.goto("/my-lessons");

  await page.getByRole("button", { name: /Lọc bài/ }).click();
  await expect(page.getByRole("radio", { name: "Việt–Anh" })).toBeVisible();
  await page.getByRole("radio", { name: "Việt–Nhật" }).click();
  await expect(page.getByTestId("lesson-Du lịch")).toBeVisible();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Lọc bài · Việt–Nhật/ })).toBeVisible();

  await page.getByRole("radio", { name: "Tất cả" }).click();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toBeVisible();
});

test("the assistant turns vaults on and the selector appears in the library", async ({ page }) => {
  await stubBrowser(page);
  await seedTwoLessons(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await page.getByRole("button", { name: "Ngăn bài theo ngôn ngữ" }).click();
  await expect(page.getByTestId("vault-card")).toBeVisible();
  await page.getByTestId("vault-card").getByRole("button", { name: "Bật Ngăn bài" }).click();
  await expect(page.getByTestId("vault-card")).toContainText("Đã bật Ngăn bài");
  await page.getByTestId("vault-card").getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Đóng trợ lý" }).click();

  await gotoTab(page, "Thư viện");
  await page.getByRole("button", { name: /Lọc bài/ }).click();
  await expect(page.getByRole("radio", { name: "Tất cả" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Việt–Anh" })).toBeVisible();
});

test("adding a lesson into a new Japanese vault stores its language pair", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.vaults.v1", JSON.stringify({ enabled: true })));
  await page.goto("/");
  await gotoTab(page, "Nhập");

  await page.getByRole("button", { name: "Ngăn mới…" }).click();
  await page.getByLabel("Ngôn ngữ luyện").selectOption({ label: "Nhật" });
  await page.getByLabel("Ngôn ngữ nghĩa").selectOption({ label: "Việt" });
  await page.getByRole("button", { name: "Dùng Ngăn này" }).click();
  await expect(page.getByRole("radio", { name: "Việt–Nhật" })).toHaveAttribute("aria-checked", "true");

  await page.getByLabel("Câu cần học").fill("こんにちは。 | Xin chào.\nありがとうございます。 | Cảm ơn bạn rất nhiều.");
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await expect(page.getByRole("button", { name: "Lưu bài học" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu bài học" }).click();

  const saved = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("pimsleur.custom-lessons.v1") ?? "{}") as { lessons: { langPair?: { practice: string; meaning: string }; pairs: { english: string }[] }[] };
    return store.lessons.find((lesson) => lesson.langPair?.practice === "ja");
  });
  expect(saved?.langPair).toEqual({ practice: "ja", meaning: "vi" });
  expect(saved?.pairs[0].english).toContain("こんにちは");
});

test("elder library: sections first, big targets, in-card confirm and tag panels, difficult entry (PO-L1 to PO-L8)", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  const pair = (id: string, en: string, vi: string, difficult = false) => ({ id, english: en, vietnamese: vi, difficult });
  await page.addInitScript((lessons) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  }, [
    { id: "inprog", title: "Đang học", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 1, completed: false, tags: ["travel"], pairs: [pair("inprog-1", "Hard sentence.", "Câu dịch khó.", true), pair("inprog-2", "Easy one.", "Câu dễ.")] },
    { id: "fresh", title: "Chưa học bài", createdAt: "2026-12-02T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [pair("fresh-1", "New one.", "Câu mới.")] },
    { id: "done", title: "Đã xong bài", createdAt: "2026-12-03T00:00:00.000Z", currentIndex: 0, completed: true, pairs: [pair("done-1", "Old one.", "Câu cũ.")] },
    { id: "zero", title: "Trống", createdAt: "2026-12-04T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [] },
  ]);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");

  const card = page.getByTestId("lesson-Đang học");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Câu 2/2");

  // PO-L1: in-progress first, then the difficult entry card, then everything else; each card once
  const order = await page.locator(".lib-list").evaluate((root) => [...root.querySelectorAll("h2, article")].map((n) => (n.tagName === "H2" ? `H:${n.textContent}` : (n.getAttribute("data-testid") ?? `A:${n.querySelector("h3")?.textContent}`))));
  expect(order.indexOf("H:Đang học dở")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("lesson-Đang học")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("A:Câu khó")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("H:Tất cả bài")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("H:Đang học dở")).toBeLessThan(order.indexOf("lesson-Đang học"));
  expect(order.indexOf("lesson-Đang học")).toBeLessThan(order.indexOf("A:Câu khó"));
  expect(order.indexOf("A:Câu khó")).toBeLessThan(order.indexOf("H:Tất cả bài"));
  expect(order.indexOf("H:Tất cả bài")).toBeLessThan(order.indexOf("lesson-Chưa học bài"));
  expect(new Set(order).size).toBe(order.length);
  await expect(page.getByText("1 câu bạn thấy chưa ổn", { exact: true })).toBeVisible();

  // PO-L2: one full-width primary at least 56px, plain-text title at least 20px, visible progress, zero-pair disabled
  const play = card.getByRole("button", { name: "Tiếp tục học" });
  const playBox = await play.boundingBox();
  expect(playBox?.height ?? 0).toBeGreaterThanOrEqual(56);
  const title = card.getByRole("heading", { name: "Đang học" });
  await expect(title).toBeVisible();
  expect(await title.evaluate((el) => el.tagName)).not.toBe("INPUT");
  expect(await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(20);
  expect((await card.locator(".lib-progress").boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(8);
  await expect(page.getByTestId("lesson-Chưa học bài").getByRole("button", { name: "Học", exact: true })).toBeVisible();
  await expect(page.getByTestId("lesson-Đã xong bài").getByRole("button", { name: "Học lại" })).toBeVisible();
  await expect(page.getByTestId("lesson-Trống").getByRole("button", { name: "Học", exact: true })).toBeDisabled();
  const moreBox = await card.getByRole("button", { name: "Tùy chọn khác" }).boundingBox();
  expect(moreBox?.width ?? 0).toBeGreaterThanOrEqual(48);
  expect(moreBox?.height ?? 0).toBeGreaterThanOrEqual(48);
  await expect(card.getByRole("button", { name: "Tùy chọn khác" })).toContainText("Khác");

  // PO-L3: search is big, filters fold behind one button that always shows the active filter
  expect((await page.getByLabel("Tìm bài").boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
  await expect(page.getByLabel("Sắp xếp bài")).toHaveCount(0);
  await page.getByRole("button", { name: /Lọc bài/ }).click();
  expect((await page.getByRole("radio", { name: "Đang học dở" }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  expect((await page.getByLabel("Sắp xếp bài").boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  await expect(page.getByLabel("Sắp xếp bài")).toHaveValue("saved");
  await page.getByRole("radio", { name: "Đang học dở" }).click();
  await expect(page.getByRole("button", { name: /Lọc bài · Đang học dở/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tất cả bài" })).toHaveCount(0);
  await page.getByRole("radio", { name: "Mọi nguồn" }).click();

  // PO-L4: reset progress needs the in-card confirm; cancel keeps everything and refocuses "Khác"
  await openLessonMenu(card);
  expect((await card.getByRole("button", { name: "Đặt lại tiến độ" }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  await card.getByRole("button", { name: "Đặt lại tiến độ" }).click();
  await expect(card.getByText(/Đặt lại tiến độ bài “Đang học” về Câu 1/)).toBeVisible();
  await expect(card.getByRole("button", { name: "Không, giữ nguyên" })).toBeFocused();
  await card.getByRole("button", { name: "Không, giữ nguyên" }).click();
  await expect(card.getByRole("button", { name: "Tùy chọn khác" })).toBeFocused();
  await expect(card).toContainText("Câu 2/2");
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Đặt lại tiến độ" }).click();
  await card.getByRole("button", { name: "Đặt lại tiến độ", exact: true }).click();
  await expect(card.getByText("Chưa học", { exact: true })).toBeVisible();

  // PO-L4: deleting a lesson happens only from the confirm button
  const zero = page.getByTestId("lesson-Trống");
  await openLessonMenu(zero);
  await zero.getByRole("button", { name: "Xóa bài", exact: true }).click();
  await expect(zero.getByRole("button", { name: "Xóa bài này" })).toBeVisible();
  await zero.getByRole("button", { name: "Xóa bài này" }).click();
  await expect(page.getByTestId("lesson-Trống")).toHaveCount(0);

  // PO-L5: leaving the tag input must not save; the panel button adds the tag to the face
  const fresh = page.getByTestId("lesson-Chưa học bài");
  await openLessonMenu(fresh);
  await fresh.getByRole("button", { name: "Quản lý nhãn" }).click();
  await fresh.getByLabel("Nhãn mới").fill("nhãn mới");
  await fresh.getByLabel("Nhãn mới").press("Tab");
  await expect(fresh.getByRole("button", { name: "nhãn mới", exact: true })).toHaveCount(0);
  await fresh.getByRole("button", { name: "Thêm nhãn" }).click();
  await expect(fresh.getByRole("button", { name: "nhãn mới", exact: true })).toBeVisible();
  expect((await fresh.getByRole("button", { name: "nhãn mới", exact: true }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);

  // PO-L6: the difficult list stays folded until asked, rows are big, "Ổn" removes the sentence and the entry card
  await expect(page.getByRole("button", { name: "Nghe", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Xem câu khó" }).click();
  await expect(page.getByRole("button", { name: "Nghe", exact: true })).toBeVisible();
  expect((await page.getByRole("button", { name: "Nghe", exact: true }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  expect((await page.getByRole("button", { name: "Ổn", exact: true }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  expect(await page.locator(".lib-hard-en").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
  await page.getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(page.getByRole("button", { name: "Xem câu khó" })).toHaveCount(0);

  // PO-L1/PO-L7: searching flattens the list; no results offers one big way back to all lessons
  await page.getByLabel("Tìm bài").fill("zzzz không có");
  await expect(page.getByText("Không tìm thấy bài phù hợp.", { exact: true })).toBeVisible();
  expect(await page.getByText("Không tìm thấy bài phù hợp.", { exact: true }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(20);
  expect((await page.getByRole("button", { name: "Xem tất cả bài" }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
  await expect(page.getByRole("heading", { name: "Đang học dở" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Tất cả bài" })).toHaveCount(0);
});

test("empty library shows one big add-lesson exit (PO-L7)", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons: [] }));
    localStorage.setItem("kwankii.settings.v1", JSON.stringify({ sampleSeeded: true }));
  });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  const empty = page.locator(".lib-empty");
  // PO-M6: with zero lessons the header add button is gone; the empty-state CTA is the only /import exit.
  await expect(page.locator(".lib-add")).toHaveCount(0);
  await expect(page.locator('a[href$="/import"]:visible')).toHaveCount(1);
  await expect(empty.getByText("Chưa có bài nào. Thêm bài đầu tiên để bắt đầu nghe và nói.")).toBeVisible();
  expect(await empty.getByText("Chưa có bài nào. Thêm bài đầu tiên để bắt đầu nghe và nói.").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(20);
  const cta = empty.getByRole("link", { name: /Thêm bài/ });
  expect((await cta.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
  await cta.click();
  await expect(page).toHaveURL(/\/import/);
});

test("library polish round two: one add exit with gear in header, filter chevron, source pill, mini progress, tab bar (PO-M1, PO-M2, PO-M3, PO-M6, PO-M7, PO-M8)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubBrowser(page, { translator: false });
  const pair = (id: string, en: string, vi: string) => ({ id, english: en, vietnamese: vi, difficult: false });
  await page.addInitScript((lessons) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  }, [
    { id: "inprog4", title: "Đang nghe dở", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 1, completed: false, pairs: [pair("ip-1", "One.", "Một."), pair("ip-2", "Two.", "Hai."), pair("ip-3", "Three.", "Ba."), pair("ip-4", "Four.", "Bốn.")] },
    { id: "done2", title: "Nghe xong rồi", createdAt: "2026-12-02T00:00:00.000Z", currentIndex: 0, completed: true, pairs: [pair("dn-1", "Old one.", "Câu cũ."), pair("dn-2", "Older one.", "Câu cũ hơn.")] },
    { id: "renamed-sample", title: "Bài mẫu đổi tên", createdAt: "2026-12-03T00:00:00.000Z", currentIndex: 0, completed: false, sample: true, pairs: [pair("rs-1", "Sample line.", "Câu mẫu.")] },
    { id: "empty0", title: "Bài trống", createdAt: "2026-12-04T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [] },
  ]);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("lesson-Đang nghe dở")).toBeVisible();

  // PO-M1: no global topbar on the Library; exactly one visible /import link; gear shares the header row, both at least 48px; nothing overlaps at 390px.
  await expect(page.locator(".topbar")).toHaveCount(0);
  await expect(page.locator('a[href$="/import"]:visible')).toHaveCount(1);
  const addBox = await page.locator(".lib-add").boundingBox();
  const gearBox = await page.getByRole("link", { name: "Cài đặt" }).boundingBox();
  const titleBox = await page.getByRole("heading", { name: "Thư viện" }).boundingBox();
  expect(addBox).not.toBeNull();
  expect(gearBox).not.toBeNull();
  expect(titleBox).not.toBeNull();
  expect(gearBox?.height ?? 0).toBeGreaterThanOrEqual(48);
  expect(gearBox?.width ?? 0).toBeGreaterThanOrEqual(48);
  expect(addBox?.height ?? 0).toBeGreaterThanOrEqual(48);
  // same row: vertical ranges overlap
  expect(gearBox!.y).toBeLessThan(addBox!.y + addBox!.height);
  expect(addBox!.y).toBeLessThan(gearBox!.y + gearBox!.height);
  // title block stays clear of the action group
  expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(addBox!.x + 1);
  expect(addBox!.x + addBox!.width).toBeLessThanOrEqual(gearBox!.x + 1);

  // PO-M3: a source that differs from the title becomes a pill on the meta row; an unstarted card has no progress bar.
  const renamed = page.getByTestId("lesson-Bài mẫu đổi tên");
  const pill = renamed.locator(".lib-source-pill");
  await expect(pill).toHaveText("Bài mẫu");
  const pillBox = await pill.boundingBox();
  const metaBox = await renamed.locator(".lib-meta").boundingBox();
  expect(pillBox).not.toBeNull();
  expect(metaBox).not.toBeNull();
  expect(pillBox!.y).toBeLessThan(metaBox!.y + metaBox!.height);
  expect(pillBox!.y + pillBox!.height).toBeGreaterThan(metaBox!.y);
  await expect(renamed.locator(".lib-progress")).toHaveCount(0);

  // PO-M8: on the Library route the active tab shows its icon, a chip background, bold text at least 16px; every tab at least 48px tall.
  const activeTab = page.locator('.tabbar-lib .tab[aria-current="page"]');
  await expect(activeTab).toBeVisible();
  const iconBox = await activeTab.locator(".tab-icon").boundingBox();
  expect(iconBox?.height ?? 0).toBeGreaterThan(0);
  expect(await activeTab.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
  expect(parseInt(await activeTab.evaluate((el) => getComputedStyle(el).fontWeight), 10)).toBeGreaterThanOrEqual(600);
  expect(await activeTab.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  const inactiveBg = await page.locator('.tabbar-lib .tab:not([aria-current="page"])').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(inactiveBg).toBe("rgba(0, 0, 0, 0)");
  const tabBoxes = await page.locator(".tabbar-lib .tab").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return r.height; }));
  for (const h of tabBoxes) expect(h).toBeGreaterThanOrEqual(48);

  // PO-M7: the mini-player bar follows completed -> 100%, otherwise (index+1)/total; "Câu n/total" is at least 16px; the bar is aria-hidden.
  const openViaMenuAndExit = async (title: string) => {
    const card = page.getByTestId(`lesson-${title}`);
    await openLessonMenu(card);
    await card.getByRole("button", { name: "Mở trình phát" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
    await expect(page.getByTestId("mini-player")).toBeVisible();
  };
  const miniRatio = async () => {
    const track = await page.locator(".mini-progress").boundingBox();
    const fill = await page.locator(".mini-progress > span").boundingBox();
    expect(track).not.toBeNull();
    expect(fill).not.toBeNull();
    return track!.width > 0 ? fill!.width / track!.width : 0;
  };
  await expect(page.locator(".mini-progress")).toHaveCount(0);

  await openViaMenuAndExit("Đang nghe dở");
  expect(Math.abs((await miniRatio()) - 0.5)).toBeLessThanOrEqual(0.02);
  expect(await page.locator(".mini-progress").getAttribute("aria-hidden")).toBe("true");
  expect(await page.locator(".mini-text small").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  // mini-player clears the tab bar at 390px
  const miniBox = await page.getByTestId("mini-player").boundingBox();
  const tabBarBox = await page.locator(".tabbar-lib").boundingBox();
  expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(tabBarBox!.y);

  await openViaMenuAndExit("Nghe xong rồi");
  expect(Math.abs((await miniRatio()) - 1)).toBeLessThanOrEqual(0.02);

  await openViaMenuAndExit("Bài trống");
  expect(await miniRatio()).toBeLessThanOrEqual(0.02);

  // PO-M2: the folded filter button carries a chevron that flips with aria-expanded, and the summary survives closing the panel.
  const filterBtn = page.locator(".lib-filter-btn");
  await expect(filterBtn).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Sắp xếp bài")).toHaveCount(0);
  expect(await filterBtn.locator(".lib-chevron").boundingBox()).not.toBeNull();
  expect(await filterBtn.locator(".lib-chevron").evaluate((el) => el.classList.contains("open"))).toBe(false);
  await filterBtn.click();
  await expect(filterBtn).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => filterBtn.locator(".lib-chevron").evaluate((el) => el.classList.contains("open"))).toBe(true);
  await page.getByRole("radio", { name: "Đang học dở" }).click();
  await filterBtn.click();
  await expect(filterBtn).toHaveAttribute("aria-expanded", "false");
  await expect(filterBtn).toContainText("Đang học dở");
  await expect(page.getByLabel("Sắp xếp bài")).toHaveCount(0);

  // PO-M1 (other routes): the global topbar is unchanged away from the Library.
  await page.goto("/");
  await expect(page.locator(".topbar")).toBeVisible();
});

test("one role size scale on Home and Library through brand size tokens (PO-S1..PO-S6, ADR 0034)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubBrowser(page, { translator: false });
  const pair = (id: string, en: string, vi: string, difficult = false) => ({ id, english: en, vietnamese: vi, difficult });
  await page.addInitScript((lessons) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  }, [
    { id: "scale-inprog", title: "Bài đang học", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 1, completed: false, tags: ["Ôn tập"], pairs: [pair("sc-1", "Hard sentence.", "Câu khó.", true), pair("sc-2", "Easy one.", "Câu dễ.")] },
    { id: "scale-fresh", title: "Bài mới tinh", createdAt: "2026-12-02T00:00:00.000Z", currentIndex: 0, completed: false, pairs: [pair("sc-3", "New one.", "Câu mới.")] },
  ]);
  const fontPx = async (sel: string) => parseFloat(await page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontSize));
  const boxH = async (sel: string) => (await page.locator(sel).first().boundingBox())?.height ?? 0;

  // --- Home route (generic chrome, raised to the Library scale) ---
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".card-main h3").first()).toBeVisible();
  // PO-S3: Home text roles.
  expect(await fontPx(".page-title")).toBe(32);
  expect(parseInt(await page.locator(".page-title").evaluate((el) => getComputedStyle(el).fontWeight), 10)).toBeGreaterThanOrEqual(600);
  expect(await fontPx(".page-sub")).toBe(16);
  expect(await fontPx(".section-head h2")).toBe(22);
  expect(await fontPx(".section-head a")).toBe(16);
  expect(await fontPx(".practice-card-title")).toBe(20);
  expect(await fontPx(".practice-card-sub")).toBe(16);
  expect(await fontPx(".card-main h3")).toBe(20);
  expect(await fontPx(".card-main p")).toBe(16);
  const metaLineHeight = parseFloat(await page.locator(".card-main p").first().evaluate((el) => getComputedStyle(el).lineHeight));
  expect(metaLineHeight).toBeGreaterThanOrEqual(22.4);
  // PO-S4: shared .btn / .icon-btn floor on the topbar.
  expect(await boxH(".topbar .btn")).toBeGreaterThanOrEqual(48);
  expect(await fontPx(".topbar .btn")).toBe(16);
  const gearBox = await page.locator(".topbar .icon-btn").boundingBox();
  expect(gearBox?.width ?? 0).toBeGreaterThanOrEqual(48);
  expect(gearBox?.height ?? 0).toBeGreaterThanOrEqual(48);
  // PO-S5: generic tab bar uses the same scale as Library.
  const homeTabs = page.locator(".tabbar .tab");
  await expect(homeTabs.first()).toBeVisible();
  for (const h of await homeTabs.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(48);
  for (const fs of await homeTabs.evaluateAll((els) => els.map((el) => getComputedStyle(el).fontSize))) expect(fs).toBe("16px");
  const homeActive = page.locator('.tabbar .tab[aria-current="page"]');
  expect(await homeActive.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  expect((await homeActive.locator(".tab-icon").boundingBox())?.height ?? 0).toBeGreaterThan(0);
  // PO-S6: mini-player (opened from Home, then exited) at the shared floor.
  await page.getByRole("button", { name: /Bài đang học/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await expect(page.getByTestId("mini-player")).toBeVisible();
  expect(await fontPx(".mini-text strong")).toBe(16);
  expect(await fontPx(".mini-text small")).toBe(16);
  const miniPlay = await page.getByTestId("mini-player").locator(".icon-btn").boundingBox();
  expect(miniPlay?.width ?? 0).toBeGreaterThanOrEqual(48);
  expect(miniPlay?.height ?? 0).toBeGreaterThanOrEqual(48);
  expect(await boxH(".mini-progress")).toBeCloseTo(6, 0);
  const miniBox = await page.getByTestId("mini-player").boundingBox();
  const homeTabBox = await page.locator(".tabbar").boundingBox();
  expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(homeTabBox!.y + 1);

  // --- Library route (same numbers, now through tokens) ---
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  const card = page.getByTestId("lesson-Bài đang học");
  await expect(card).toBeVisible();
  // PO-S3: Library text roles; the 15px difficult-lesson exception is closed.
  expect(await fontPx(".lib-title-page")).toBe(32);
  expect(await fontPx(".lib-subtitle")).toBe(16);
  expect(await fontPx(".lib-section-title")).toBe(22);
  expect(await fontPx(".lib-title")).toBe(20);
  expect(await fontPx(".lib-meta")).toBe(16);
  expect(await fontPx(".lib-difficult-title")).toBe(20);
  expect(await fontPx(".lib-difficult-sub")).toBe(16);
  expect(await boxH(".lib-progress")).toBeCloseTo(8, 0);
  // PO-S4: primary 56/18, secondary/dots 17 or 48+, tag chips now 48.
  expect(await fontPx(".lib-play")).toBe(18);
  expect(await card.locator(".lib-play").evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(56);
  expect(await fontPx(".lib-dots")).toBe(17);
  expect(await fontPx(".lib-tag")).toBe(16);
  expect(await boxH(".lib-tag")).toBeGreaterThanOrEqual(48);
  expect(await fontPx(".lib-add")).toBe(16);
  expect(await page.locator(".lib-btn-secondary").evaluate((el) => getComputedStyle(el).fontSize)).toBe("17px");
  expect(await page.locator(".lib-btn-primary").evaluate((el) => getComputedStyle(el).fontSize)).toBe("18px");
  await page.locator(".lib-btn-secondary").click();
  await expect(page.locator(".lib-hard-lesson")).toBeVisible();
  expect(await fontPx(".lib-hard-lesson")).toBe(16);
  expect(await fontPx(".lib-hard-en")).toBe(18);
  expect(await fontPx(".lib-hard-vi")).toBe(17);
  // PO-S5: Library tabs keep 16px/48px through the generic .tab.
  const libTabs = page.locator(".tabbar-lib .tab");
  for (const h of await libTabs.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(48);
  for (const fs of await libTabs.evaluateAll((els) => els.map((el) => getComputedStyle(el).fontSize))) expect(fs).toBe("16px");
  const libActive = page.locator('.tabbar-lib .tab[aria-current="page"]');
  expect((await libActive.locator(".tab-icon").boundingBox())?.height ?? 0).toBeGreaterThan(0);
  // No essential text below 16px on either surface (closed glyph exceptions excluded).
  const essential = [".lib-title-page", ".lib-subtitle", ".lib-add", ".lib-search", ".lib-filter-btn", ".lib-pill", ".lib-sort", ".lib-section-title", ".lib-title", ".lib-meta", ".lib-tag", ".lib-difficult-title", ".lib-difficult-sub", ".lib-hard-en", ".lib-hard-vi", ".lib-hard-lesson", ".lib-menu-item", ".lib-play", ".lib-dots"];
  for (const sel of essential) {
    const loc = page.locator(sel).first();
    if (await loc.count()) expect(await loc.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), sel).toBeGreaterThanOrEqual(16);
  }
});

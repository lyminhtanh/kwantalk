import { expect, Locator, Page, test } from "@playwright/test";
import * as pako from "pako";
// Lessons live in IndexedDB since ADR 0021; these helpers read/write that store (legacy
// localStorage copy is only a fallback for a store that has not migrated yet).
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

async function clearLessonStore(page: Page) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.open("kwankii-lessons", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => {
        const del = req.result.transaction("kv", "readwrite").objectStore("kv").delete("store");
        del.onsuccess = () => resolve();
        del.onerror = () => resolve();
      };
      req.onerror = () => resolve();
    });
  });
  await page.evaluate(() => localStorage.removeItem("pimsleur.custom-lessons.v1"));
}

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Stub speech and Translator at the browser boundary. Speech completes instantly; log is on window.__spoken. */
async function stubBrowser(page: Page, opts: { translator?: boolean; translatorAvailability?: string; heldSpeech?: boolean } = { translator: true }) {
  await page.addInitScript(({ withTranslator, availability, heldSpeech }) => {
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
    w.__speechCancelled = 0;
    w.__hasPendingUtterance = () => pending !== null;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) {
          (w.__spoken as string[]).push(`${u.lang}${u.voice ? "@" + u.voice.voiceURI : ""}:${u.text}`);
          pending = u;
          if (!heldSpeech) setTimeout(() => { if (pending === u) { pending = null; u.onend?.(); } }, 20);
        },
        cancel() { if (pending) (w.__speechCancelled as number) += 1; pending = null; },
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
  }, { withTranslator: opts.translator ?? true, availability: opts.translatorAvailability ?? "available", heldSpeech: opts.heldSpeech ?? false });
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

/** The Cloudflare card only shows once a valid Worker is saved (ADR 0037); seed one so Settings tests can reach it. */
async function seedWorker(page: Page, url = "https://voice.test") {
  await page.addInitScript((workerUrl) => {
    // only when absent: an init script reruns on reload and must not undo the toggle the test just set
    if (!localStorage.getItem("kwankii.cloudvoice.v1")) {
      localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: false, url: workerUrl, key: "secret-key", storeClips: true }));
    }
  }, url);
}

async function gotoTab(page: Page, name: string) {
  if (name === "Nhập") {
    // ADR 0096: on /my-lessons the only visible "Thêm bài" link is the global header one
    await page.getByRole("link", { name: /Thêm bài/ }).click();
    return;
  }
  if (name === "Cài đặt") {
    // already on the settings page: its nav tab is the current page, nothing to click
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

async function openImportAdvanced(page: Page) {
  const open = page.getByRole("button", { name: "Đóng tuỳ chọn nâng cao" });
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await open.isVisible().catch(() => false)) return;
    await page.getByRole("button", { name: "Tuỳ chọn nâng cao" }).click();
    await open.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined);
  }
}

async function openAdvanced(page: Page) {
  // Settings tiers replaced the old disclosures; only the Cloudflare card still collapses.
  // With no valid Worker saved the card is hidden entirely (ADR 0037), and there is nothing to open.
  const hasWorker = await page.evaluate(() => {
    try {
      const config = JSON.parse(localStorage.getItem("kwankii.cloudvoice.v1") ?? "null") as { url?: unknown; key?: unknown } | null;
      if (!config || typeof config.url !== "string" || typeof config.key !== "string" || !config.key) return false;
      const url = new URL(config.url.trim());
      return url.protocol === "https:" || ((url.hostname === "localhost" || url.hostname === "127.0.0.1") && url.protocol === "http:");
    } catch {
      return false;
    }
  }).catch(() => false);
  if (!hasWorker) return;
  const toggle = page.getByTestId("cf-toggle");
  await toggle.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined);
  if ((await toggle.count()) === 0) return;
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

/** Recording sources are peer tabs on the main import path (ADR 0056) — reached without opening “Tuỳ chọn nâng cao”. */
async function openMoreWays(page: Page) {
  await page.getByRole("tab", { name: "Ghi âm bằng micro" }).click();
}

async function createLesson(page: Page, title: string, lines: string) {
  await gotoTab(page, "Nhập");
  await page.getByLabel("Câu cần học").fill(lines);
  await page.getByTestId("import-parse-btn").click();
  await page.locator("#lesson-title").fill(title);
}

// ADR 0068: CTA reads "Lưu thành bài học (N câu)", so match the counted wording.
const save = (page: Page) => page.getByRole("button", { name: /Lưu thành bài học \(\d+ câu\)/ });

/** Secondary card actions (edit, tags, original audio, delete) live in the ⋮ overflow menu. */
async function openLessonMenu(card: Locator) {
  await card.getByRole("button", { name: "Tùy chọn khác" }).click();
}
const sheet = (page: Page) => page.getByRole("dialog");

test("create, translate, save, edit, play, pause/resume, complete, export, import", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  await page.getByTestId("import-parse-btn").click();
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
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("2 bài học")).toBeVisible();

  // duplicate title gets suffix
  await createLesson(page, "Cafe", "One. | Một.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  // (ADR 0050: the title is static until rename is chosen from the ⋯ menu)
  await openLessonMenu(page.getByTestId("lesson-Cafe (2)"));
  await page.getByTestId("lesson-Cafe (2)").getByRole("button", { name: "Sửa tên bài" }).click();
  await expect(page.getByLabel("Tên bài", { exact: true }).first()).toHaveValue("Cafe (2)");

  // persists across reload
  await page.reload();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("3 bài học")).toBeVisible();

  // reorder, then mark difficult by self-grading Chưa ổn during playback
  const first = page.getByTestId("lesson-Cafe");
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Sửa câu", exact: true }).click();
  await first.getByLabel("Chuyển xuống").first().click();
  await expect(first.getByLabel("Sửa câu Anh 1")).toHaveValue("Hello there.");

  // remove + undo (ADR 0098: undo is a visible ≥48px touch target, not underlined inline text)
  await first.getByLabel("Xóa câu").first().click();
  const undoBtn = page.getByRole("button", { name: "Hoàn tác" });
  const undoBox = await undoBtn.boundingBox();
  expect(undoBox).not.toBeNull();
  expect(undoBox!.height).toBeGreaterThanOrEqual(48);
  await undoBtn.click();
  await expect(first.getByLabel("Sửa câu Anh 1")).toHaveValue("Hello there.");
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Xong" }).click();

  // mark the first pair difficult by self-grading Chưa ổn after its reveal
  await first.getByRole("button", { name: "Phát", exact: true }).click();
  await sheet(page).getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click();
  await expect(sheet(page).getByTestId("difficult-hint")).toBeVisible();
  await expect(sheet(page).getByTestId("difficult-hint")).toContainText("đã vào danh sách Câu khó");
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await expect(page.getByText("Câu khó · 1 câu")).toBeVisible();
  await expect(page.getByTestId("difficult-explain")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("difficult-explain")).toHaveCount(0);

  // Resume lands on the saved reveal phase of pair 1 (ADR 0045): it is graded without re-speaking,
  // so the spoken log starts at pair 2.
  await page.evaluate(() => ((window as unknown as { __spoken: string[] }).__spoken.length = 0));
  await first.getByRole("button", { name: /Tiếp tục/ }).click();
  await gradeOk(page, 2);
  await expect(sheet(page).getByText("Xong bài!")).toBeVisible({ timeout: 15_000 });
  const log = await spoken(page);
  expect(log.slice(0, 3)).toEqual(["en-US@en-a:Hello there.", "en-US@en-a:Hello there.", "vi-VN@vi-a:Cảm ơn."]);
  expect(log).toHaveLength(5);
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await expect(first.getByRole("button", { name: /Phát lại/ })).toBeVisible();

  // difficult review: each marked pair once
  await page.evaluate(() => ((window as unknown as { __spoken: string[] }).__spoken.length = 0));
  await page.getByRole("button", { name: "Phát câu khó" }).click();
  await expect.poll(async () => (await spoken(page)).length).toBe(3);

  // pause / resume keeps position and does not complete
  await gotoTab(page, "Cài đặt");
  await setPauseScale(page, "3");
  await gotoTab(page, "Thư viện");
  await first.getByRole("button", { name: /Phát lại/ }).click();
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(first.getByText("đã hoàn thành")).toHaveCount(0);

  // export (Sao lưu now lives in Settings)
  await gotoTab(page, "Cài đặt");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Tải một bản sao bài học xuống máy (gồm bài và tiến độ)" }).click(),
  ]);
  const backup = testInfo.outputPath("backup.json");
  await download.saveAs(backup);
  const data = JSON.parse(readFileSync(backup, "utf8"));
  expect(data.lessons).toHaveLength(3);

  // invalid import is all-or-nothing
  const bad = testInfo.outputPath("bad.json");
  writeFileSync(bad, JSON.stringify({ ...data, lessons: [...data.lessons, { id: "x" }] }));
  await page.getByTestId("import-file").setInputFiles(bad);
  await expect(page.getByText(/Tệp bản sao bài học này không đúng dạng/)).toBeVisible();

  // valid import keeps colliding lessons separately
  await page.getByTestId("import-file").setInputFiles(backup);
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("6 bài học")).toBeVisible();
  await expect(page.getByTestId(/^lesson-Cafe/).last()).toBeVisible();

  // delete whole lesson asks confirmation
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Xóa bài" }).click();
  await first.getByTestId("delete-confirm").getByRole("button", { name: "Không xoá" }).click();
  await expect(page.getByText("6 bài học")).toBeVisible();
  await openLessonMenu(first);
  await first.getByRole("button", { name: "Xóa bài" }).click();
  await first.getByTestId("delete-confirm").getByRole("button", { name: "Xóa bài" }).click();
  await expect(page.getByText("5 bài học")).toBeVisible();
});

// ADR 0107: difficult session carries a fixed badge in the player head;
// a normal lesson play has none. Held speech keeps the session from ending.
test("difficult session badge shows in player head, normal play has none", async ({ page }) => {
  await stubBrowser(page, { heldSpeech: true });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await putLessonStore(page, {
    version: 1,
    lessons: [{
      id: "badge-lesson", title: "Badge", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: false,
      pairs: [
        { id: "b1", english: "Hard one.", vietnamese: "Câu khó một.", difficult: true },
        { id: "b2", english: "Hard two.", vietnamese: "Câu khó hai.", difficult: true },
        { id: "b3", english: "Easy.", vietnamese: "Câu dễ.", difficult: false },
      ],
    }],
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("hard-count").click();
  await expect(sheet(page).getByTestId("difficult-session-badge")).toHaveText("Câu khó · 2 câu");
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Badge").getByRole("button", { name: "Phát", exact: true }).click();
  await expect(sheet(page).getByTestId("stage-seek")).toBeVisible();
  await expect(sheet(page).getByTestId("difficult-session-badge")).toHaveCount(0);
});

test("shows notice when Translator API is missing and keeps manual entry", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("Good morning.");
  await page.getByTestId("import-parse-btn").click();
  await page.locator("#lesson-title").fill("Manual");
  await openImportAdvanced(page);
  await page.getByRole("button", { name: "Dịch câu còn thiếu" }).click();
  await expect(page.getByText(/chưa có Translator API/)).toBeVisible();
  await page.getByLabel("Nghĩa tiếng Việt 1").fill("Chào buổi sáng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("2 bài học")).toBeVisible();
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
  await page.getByLabel("Bật sao chép bài và tiến độ sang máy khác").check();
  await expect(page.getByRole("status")).toContainText("Đã đồng bộ");
  await expect.poll(() => syncReads).toBeGreaterThan(0);
  await expect.poll(() => uploaded.map((item) => item.kind)).toEqual(expect.arrayContaining(["lesson", "progress"]));
  const lessonRevision = uploaded.find((item) => item.kind === "lesson");
  expect(lessonRevision?.lesson).not.toHaveProperty("published");
  await expect(page.getByRole("button", { name: "Lấy bài từ bản sao cũ" })).toBeVisible();
  await expect.poll(() => audioReads).toBe(0);

  await page.getByLabel("Sao chép bản ghi âm và câu giọng đọc trên mạng").check();
  await expect.poll(() => audioReads).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Đồng bộ ngay", exact: true }).click();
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
  await expect(page.locator(".row-title", { hasText: "Chỗ lưu trên mạng của bạn (Cloudflare)" })).toBeVisible();
  await expect(page.getByText(/Giọng đọc trên mạng: chỗ lưu trên mạng chưa có/)).toBeVisible();
  await expect(page.getByText(/Sao chép bài sang máy khác: đã sẵn sàng trên máy chủ/)).toBeVisible();
  await expect(page.getByLabel("Bật giọng đọc trên mạng")).toBeDisabled();
  await expect(page.getByLabel("Bật sao chép bài và tiến độ sang máy khác")).toBeEnabled();
});

test("voice picker saves a voice per language and uses it for speech", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Giọng tiếng Anh").locator("option")).toHaveCount(3);
  await expect(page.getByLabel("Giọng tiếng Việt").locator("option")).toHaveCount(2);

  await page.getByLabel("Giọng tiếng Anh").selectOption({ label: "Bob (en-GB)" });
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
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

  await seedWorker(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)").fill("https://voice.test");
  await page.getByLabel("Mã của app (app key — mã riêng của bạn, đừng chia sẻ)").fill("secret-key");
  await page.getByRole("button", { name: "Thử kết nối" }).click();
  await openAdvanced(page);
  await expect(page.getByText(/Kết nối được/)).toBeVisible();

  // disabled until switched on: English still uses the browser voice
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect.poll(async () => (await spoken(page)).length).toBe(1);
  expect(calls).toBe(0);

  await page.getByLabel("Bật giọng đọc trên mạng").check();
  await expect(page.getByLabel("Giọng tiếng Anh").locator("optgroup")).toHaveCount(3);
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect.poll(() => calls).toBe(1);
  expect(auth[0]).toBe("Bearer secret-key");

  // same sentence again comes from the browser cache, not the worker
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __played: number }).__played)).toBe(2);
  expect(calls).toBe(1);

  // Cloud Voice only handles English. Skip Vietnamese preview; assert no worker call follows the English cache hit.
  expect(calls).toBe(1);

  // quota error: new sentence falls back to the browser voice and tells the learner
  // another speaker: the sentence stored under the first speaker plays instead of a new request (ADR 0010)
  quota = true;
  await page.getByLabel("Giọng tiếng Anh").selectOption({ label: "Luna (Giọng trên mạng) (en-US)" });
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __played: number }).__played)).toBe(3);
  expect(calls).toBe(1);

  // quota error on a sentence that is not stored: falls back to the browser voice and tells the learner
  await page.getByRole("button", { name: "Xoá giọng đọc…" }).click();
  await page.getByTestId("confirm-dialog-yes").click();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  const before = (await spoken(page)).length;
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect.poll(async () => (await spoken(page)).length).toBe(before + 1);
  expect(calls).toBe(3);
  // (ADR 0089) the notice now also reassures: a strange new voice is not a mistake and learning continues
  await expect(page.getByText(/Đang dùng giọng dự phòng\. Không sao, vẫn học được/)).toBeVisible();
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
    const box = page.getByLabel("Câu hỏi cho trợ lý");
    // The assistant ignores a send while the previous answer is still thinking; retry until the box clears.
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await box.fill(question);
      await page.getByRole("button", { name: "Gửi câu hỏi", exact: true }).click();
      if ((await box.inputValue().catch(() => question)) === "") return;
      await page.waitForTimeout(250);
    }
    throw new Error(`guide did not accept question: ${question}`);
  };

  await ask("Làm sao đồng bộ bài sang máy khác?");
  const backup = page.getByTestId("guide-backup");
  await expect(backup).toBeVisible();
  // Several matches show titles only (ADR 0026); tapping the title asks again and opens that page in full.
  await backup.click();
  await expect(page.getByTestId("guide-backup").last()).toContainText("Bản sao bài học của bạn để giữ riêng (sao lưu)");

  await ask("muốn dùng giọng cloudflare miễn phí");
  const cloud = page.getByTestId("guide-cloud-voice").last();
  await expect(cloud).toBeVisible();

  await ask("xyzzy plugh");
  await expect(page.getByText(/chưa có hướng dẫn cho câu này/)).toBeVisible({ timeout: 15_000 });

  // The guide stays inside the bot: the script downloads in place, no navigation to /cloud-voice.
  const download = cloud.getByRole("link", { name: /Tải script cài đặt/ });
  await expect(download).toHaveAttribute("download", "");
  await download.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "Trợ lý hướng dẫn" })).toBeVisible();
});

test("settings opens the guide with the cloud voice answer", async ({ page }) => {
  await stubBrowser(page);
  await seedWorker(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Hỏi trợ lý cách cài" }).click();
  await expect(page.getByTestId("guide-cloud-voice")).toBeVisible();
});

/** Fake tab capture, microphone, and speech recognition. Recognition "hears" two phrases shortly after start(track). */
async function stubRecording(page: Page, opts: { recognition?: "available" | "unavailable" | "none" | "error"; microphone?: "ok" | "denied" | "none"; tab?: "ok" | "denied" } = {}) {
  await page.addInitScript(({ mode, microphone, tab }) => {
    const w = window as unknown as Record<string, unknown>;
    const fakeStream = async () => {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      oscillator.connect(destination);
      oscillator.start();
      return destination.stream;
    };
    navigator.mediaDevices.getDisplayMedia = tab === "denied"
      ? async () => { throw new DOMException("cancelled", "NotAllowedError"); }
      : fakeStream;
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
      static available = async () => (mode === "error" ? "available" : mode);
      static install = async () => true;
      private timers: number[] = [];
      private results: { isFinal: boolean; 0: { transcript: string } }[] = [];
      private emit(text: string) {
        this.results.push({ isFinal: true, 0: { transcript: text } });
        this.onresult?.({ resultIndex: this.results.length - 1, results: this.results });
      }
      start(track?: MediaStreamTrack) {
        (w.__recNetwork as boolean[]).push(this.processLocally !== true);
        if (mode === "error") { this.timers.push(window.setTimeout(() => (this.onerror as ((e: unknown) => void) | null)?.({ error: "audio-capture" }), 200)); return; }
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
  }, { mode: opts.recognition ?? "available", microphone: opts.microphone ?? "ok", tab: opts.tab ?? "ok" });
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

test("a recognition failure shows a plain next step, never the raw error code (ADR 0072)", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page, { recognition: "error" });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /^Dừng/ }).click();
  const box = page.locator(".error-box");
  // ADR 0142: the unresolved audio-capture failure is named plainly, never the raw code.
  await expect(box).toContainText("Không ghi được âm thanh từ micro/thiết bị phát. Hãy kiểm tra micro và thiết bị âm thanh, rồi thử ghi âm lại; hoặc quay lại màn Thêm bài và tải file âm thanh lên.");
  await expect(box).not.toContainText("audio-capture");
  await expect(box).not.toContainText("(");
});

test("record a tab, review sentences, keep the audio, play it back, and delete it with the lesson", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);

  await page.getByRole("button", { name: "Ghi âm từ tab" }).click();
  await expect(page.getByTestId("live-text")).toContainText("Hello there. How are you today?");
  // ADR 0070: recording state is unmistakable — indicator beside a neutral (non-danger) stop,
  // and the live transcript splits the finished segment into its two sentences, numbered.
  await expect(page.getByTestId("recording-indicator")).toContainText("Đang ghi");
  const stopButton = page.getByRole("button", { name: /^Dừng/ });
  await expect(stopButton).not.toHaveClass(/danger/);
  await expect(page.getByTestId("live-item")).toHaveCount(2);
  await page.waitForTimeout(700);
  await expect(page.getByTestId("live-item")).toHaveCount(3);
  await page.getByRole("button", { name: /^Dừng/ }).click();

  await expect(page.getByLabel("Câu cần học")).toHaveValue("Hello there.\nHow are you today?\nI am fine.");
  expect((await page.evaluate(() => (window as unknown as { __recNetwork: boolean[] }).__recNetwork))[0]).toBe(false);

  await page.getByTestId("import-parse-btn").click();
  await expect(page.locator("#lesson-title")).toHaveValue(/^Ghi âm /);
  for (const [index, text] of ["Xin chào.", "Bạn khỏe không?", "Tôi khỏe."].entries()) {
    await page.getByLabel(`Nghĩa tiếng Việt ${index + 1}`).fill(text);
  }
  // ADR 0068: unticking sentence 2 drops it from the saved lesson; sentences 1 and 3 keep their clips.
  await page.getByLabel("Giữ câu 2 trong bài lưu").click();
  await expect(page.getByRole("button", { name: "Lưu thành bài học (2 câu)" })).toBeVisible();
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect.poll(() => audioRows(page)).toBe(1);

  await gotoTab(page, "Thư viện");
  await expect(page).toHaveURL(/\/my-lessons$/);
  await page.reload();
  const card = page.getByTestId(/^lesson-Ghi âm/);
  await openLessonMenu(card);
  await expect(card.getByRole("button", { name: "Nghe bản gốc" })).toBeVisible();
  await card.getByRole("button", { name: "Sửa câu", exact: true }).click();
  await expect(card.getByLabel("Nghe câu gốc 2 (xấp xỉ)")).toBeVisible();
  // ADR 0068: sentence 3 survived the untick (now index 2) with its own recording clip.
  await expect(card.getByLabel("Nghe câu gốc 1 (xấp xỉ)")).toBeVisible();
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Nghe bản gốc" }).click();
  await openLessonMenu(card);
  await expect(card.getByRole("button", { name: "Dừng bản gốc" })).toBeVisible();
  await card.getByRole("button", { name: "Dừng bản gốc" }).click();

  await openLessonMenu(card);
  await card.getByRole("button", { name: "Xóa âm thanh" }).click();
  await card.getByTestId("delete-confirm").getByRole("button", { name: "Xóa âm thanh" }).click();
  await expect(card.getByRole("button", { name: "Nghe bản gốc" })).toHaveCount(0);
  expect(await audioRows(page)).toBe(0);
  await expect(card).toContainText("2 câu");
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

  await page.getByTestId("import-parse-btn").click();
  await expect(page.locator("#lesson-title")).toHaveValue(/^Ghi âm micro /);
  for (const [index, text] of ["Xin chào.", "Bạn khỏe không?", "Tôi khỏe."].entries()) {
    await page.getByLabel(`Nghĩa tiếng Việt ${index + 1}`).fill(text);
  }
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect.poll(() => audioRows(page)).toBe(1);
});

/** Start the sample lesson, exit to the mini-player, resume it, and return the speech-cancel count. Caller registers stubBrowser then stubRecording first (order matters: stubBrowser clears SpeechRecognition). */
async function resumeSampleInMini(page: Page) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText(/Đang phát — Câu/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __hasPendingUtterance: () => boolean }).__hasPendingUtterance())).toBe(true);
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await mini.getByRole("button", { name: "Phát nhanh" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __hasPendingUtterance: () => boolean }).__hasPendingUtterance())).toBe(true);
  return page.evaluate(() => (window as unknown as { __speechCancelled: number }).__speechCancelled);
}

test("beginning a microphone recording stops current playback but keeps the mini-player (ADR 0070)", async ({ page }) => {
  await presetSpeakingPromptOff(page);
  await stubBrowser(page, { heldSpeech: true });
  await stubRecording(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText(/Đang phát — Câu/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __hasPendingUtterance: () => boolean }).__hasPendingUtterance())).toBe(true);
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  // Exit stops playback; resume from the mini (ADR 0073: SVG play icon, locate by aria-label).
  await mini.getByRole("button", { name: "Phát nhanh" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __hasPendingUtterance: () => boolean }).__hasPendingUtterance())).toBe(true);
  const cancelsBefore = await page.evaluate(() => (window as unknown as { __speechCancelled: number }).__speechCancelled);

  await gotoTab(page, "Nhập");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();

  // playback is cancelled before the mic opens; the mini-player itself stays mounted
  await expect.poll(() => page.evaluate(() => (window as unknown as { __speechCancelled: number }).__speechCancelled)).toBeGreaterThan(cancelsBefore);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __hasPendingUtterance: () => boolean }).__hasPendingUtterance())).toBe(false);
  await expect(page.getByTestId("mini-player")).toBeVisible();
  await expect(page.getByTestId("recording-indicator")).toContainText("Đang ghi");
  await page.getByRole("button", { name: /^Dừng/ }).click();
});

test("refusing the microphone keeps current playback and its place (ADR 0095)", async ({ page }) => {
  await presetSpeakingPromptOff(page);
  await stubBrowser(page, { heldSpeech: true });
  await stubRecording(page, { microphone: "denied" });
  const cancelsBefore = await resumeSampleInMini(page);
  await gotoTab(page, "Nhập");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();
  await expect(page.locator(".error-box")).toContainText("chưa cho phép micro");
  // Nothing was recorded, so playback must be untouched: no new cancel, utterance still pending.
  expect(await page.evaluate(() => (window as unknown as { __speechCancelled: number }).__speechCancelled)).toBe(cancelsBefore);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __hasPendingUtterance: () => boolean }).__hasPendingUtterance())).toBe(true);
  await expect(page.getByTestId("mini-player")).toBeVisible();
});

test("cancelling tab share keeps current playback and its place (ADR 0095)", async ({ page }) => {
  await presetSpeakingPromptOff(page);
  await stubBrowser(page, { heldSpeech: true });
  await stubRecording(page, { tab: "denied" });
  const cancelsBefore = await resumeSampleInMini(page);
  await gotoTab(page, "Nhập");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm từ tab" }).click();
  await expect(page.locator(".error-box")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __speechCancelled: number }).__speechCancelled)).toBe(cancelsBefore);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __hasPendingUtterance: () => boolean }).__hasPendingUtterance())).toBe(true);
  await expect(page.getByTestId("mini-player")).toBeVisible();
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

  await page.getByTestId("import-parse-btn").click();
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
  await page.getByTestId("import-parse-btn").click();
  for (const index of [1, 2, 3]) await page.getByLabel(`Nghĩa tiếng Việt ${index}`).fill(`Câu ${index}`);
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect.poll(() => audioRows(page)).toBe(1);
  await gotoTab(page, "Thư viện");
  await openLessonMenu(page.getByTestId(/^lesson-Ghi âm/));
  await page.getByTestId(/^lesson-Ghi âm/).getByRole("button", { name: "Xóa bài" }).click();
  await page.getByTestId(/^lesson-Ghi âm/).getByTestId("delete-confirm").getByRole("button", { name: "Xóa bài" }).click();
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

test("recording guide splits into two tip cards with the limit note by the controls (ADR 0069)", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await expect(page.getByTestId("rec-tip-tab")).toContainText("Khuyên dùng");
  await expect(page.getByTestId("rec-tip-tab")).toContainText("Chia sẻ âm thanh tab");
  await expect(page.getByTestId("rec-tip-microphone")).toContainText("máy/loa khác");
  await expect(page.getByText(/hãy tôn trọng bản quyền/)).toHaveCount(0);
  const note = page.getByTestId("rec-limit-note");
  await expect(note).toContainText("10 phút");
  await expect(note).toContainText("học cá nhân");
  await expect(note.locator("xpath=ancestor::*[contains(@class,'card-actions')]")).toHaveCount(1);
  await expect(page.locator(".card-actions")).toContainText("10 phút");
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
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  expect((await media()).title).toBeNull();

  await page.getByTestId("lesson-Media").getByRole("button", { name: "Phát", exact: true }).click();
  await expect.poll(media).toMatchObject({ title: "Media", artist: "Câu 1/3", state: "playing" });
  expect(await page.evaluate(() => (window as unknown as { __silentPlays: number }).__silentPlays)).toBeGreaterThan(0);

  await press("nexttrack");
  await expect.poll(media).toMatchObject({ artist: "Câu 2/3", state: "playing" });
  await press("previoustrack");
  await expect.poll(media).toMatchObject({ artist: "Câu 1/3" });

  await press("pause");
  await expect.poll(media).toMatchObject({ title: "Media", state: "paused" });
  await expect(page.getByRole("dialog").getByRole("button", { name: "Phát", exact: true })).toBeVisible();

  await press("play");
  await expect.poll(media).toMatchObject({ state: "playing" });

  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await openLessonMenu(page.getByTestId("lesson-Media"));
  await page.getByTestId("lesson-Media").getByRole("button", { name: "Xóa bài" }).click();
  await page.getByTestId("lesson-Media").getByTestId("delete-confirm").getByRole("button", { name: "Xóa bài" }).click();
  await expect.poll(media).toMatchObject({ title: null, state: "none" });
});

test("translation waits for a click when the language pack must be downloaded, and non-English lines are flagged", async ({ page }) => {
  await stubBrowser(page, { translator: true, translatorAvailability: "downloadable" });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("Good morning everyone.\nXin chào các bạn, hôm nay thế nào?\nOk.");
  await page.getByTestId("import-parse-btn").click();
  await page.locator("#lesson-title").fill("Mixed");

  await expect(page.getByTestId("language-warning")).toContainText("Câu 2");
  await expect(page.getByTestId("language-warning")).not.toContainText("Câu 3");
  await expect(page.getByLabel("Nghĩa tiếng Việt 1")).toHaveValue("");
  await openImportAdvanced(page);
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
  await page.getByTestId("import-parse-btn").click();
  for (const index of [1, 2, 3]) await page.getByLabel(`Nghĩa tiếng Việt ${index}`).fill(`Câu ${index}`);
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect.poll(() => audioRows(page)).toBe(1);
}

test("zip backup with recordings restores audio on new lesson ids, and a damaged zip changes nothing", async ({ page }, testInfo) => {
  await stubBrowser(page);
  await stubRecording(page);
  await recordLesson(page);
  await gotoTab(page, "Cài đặt");

  // without the options the backup is plain JSON
  const [plain] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Tải một bản sao bài học xuống máy (gồm bài và tiến độ)" }).click()]);
  expect(plain.suggestedFilename()).toMatch(/\.json$/);

  await page.getByLabel("Kèm bản ghi âm của các bài").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Tải một bản sao bài học xuống máy (gồm bài và tiến độ)" }).click()]);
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
  await expect(page.getByText("4 bài học")).toBeVisible();
  await expect.poll(() => audioRows(page)).toBe(2);
  await openLessonMenu(page.getByTestId(/^lesson-Ghi âm/).first());
  await expect(page.getByTestId(/^lesson-Ghi âm/).first().getByRole("button", { name: "Nghe bản gốc" })).toBeVisible();

  // deleting the original leaves the imported copy playable
  await page.getByTestId(/^lesson-Ghi âm/).first().getByRole("button", { name: "Xóa bài" }).click();
  await page.getByTestId(/^lesson-Ghi âm/).first().getByTestId("delete-confirm").getByRole("button", { name: "Xóa bài" }).click();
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
  await expect(page.getByText(/Tệp bản sao bài học này không đúng dạng/)).toBeVisible();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("3 bài học")).toBeVisible();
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

  await seedWorker(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)").fill("https://voice.test");
  await page.getByLabel("Mã của app (app key — mã riêng của bạn, đừng chia sẻ)").fill("secret-key");
  await page.getByLabel("Bật giọng đọc trên mạng").check();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu");

  // switching the store off means every play asks the worker
  await page.getByLabel("Lưu câu đã đọc trên máy").uncheck();
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect.poll(() => requested.length).toBe(1);
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect.poll(() => requested.length).toBe(2);
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu");

  // switching it on stores the sentence, and a replay is free
  await page.getByLabel("Lưu câu đã đọc trên máy").check();
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 1 câu", { timeout: 10_000 });
  await page.getByRole("button", { name: "Nghe thử", exact: true }).first().click();
  await page.waitForTimeout(300);
  expect(requested.length).toBe(3);

  // prefetch: duplicates and stored sentences cost nothing
  await createLesson(page, "Fetch", "Good morning.\nGood morning.\nSee you soon.\nHave a nice day.\nThank you.");
  await page.getByLabel("Nghĩa tiếng Việt 1").fill("a");
  await page.getByLabel("Nghĩa tiếng Việt 2").fill("b");
  await page.getByLabel("Nghĩa tiếng Việt 3").fill("c");
  await page.getByLabel("Nghĩa tiếng Việt 4").fill("d");
  await page.getByLabel("Nghĩa tiếng Việt 5").fill("e");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await expect(page.getByTestId("voice-store")).toContainText(/Đã lưu \d+ câu/, { timeout: 10_000 });
  if (!(await page.getByTestId("voice-store").innerText()).includes("Đã lưu 0 câu")) {
    await page.getByRole("button", { name: "Xoá giọng đọc…" }).click();
    await page.getByTestId("confirm-dialog-yes").click();
    await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  }
  requested.length = 0;
  await gotoTab(page, "Thư viện");
  const card = page.getByTestId("lesson-Fetch");
  quota = true;
  await openLessonMenu(card);
  // ADR 0090: the menu item carries the card-face label "Tải xuống", not a second name for the same job
  await expect(card.getByTestId("lesson-menu-download")).toContainText("Tải xuống");
  await expect(card.getByTestId("lesson-menu-download")).toBeEnabled();
  await card.getByTestId("lesson-menu-download").click();
  await expect(page.getByText(/Hết hạn mức miễn phí hôm nay/)).toBeVisible();
  const afterQuota = requested.length;
  expect(afterQuota).toBe(1); // stopped at the first 429
  quota = false;
  await openLessonMenu(card);
  await card.getByTestId("lesson-menu-download").click();
  await expect(page.getByTestId("app-toast")).toContainText(/Đã tải 9 câu|Downloaded 9 sentences/);
  expect(requested.length).toBe(10); // the quota attempt plus nine unique clips after recovery
  // ADR 0090: once fully downloaded the menu item mirrors the card-face button —
  // same label ("Tải xuống" -> "Đã tải"), disabled, so it cannot re-trigger a useless prefetch
  await openLessonMenu(card);
  await expect(card.getByTestId("lesson-menu-download")).toContainText("Đã tải");
  await expect(card.getByTestId("lesson-menu-download")).toBeDisabled();
  expect(requested.length - afterQuota).toBe(9);

  // the voice store goes into a zip and back
  await gotoTab(page, "Cài đặt");
  await page.getByLabel("Kèm cả âm thanh giọng đọc đã tải về máy (để nghe không cần mạng)").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Tải một bản sao bài học xuống máy (gồm bài và tiến độ)" }).click()]);
  const zipPath = testInfo.outputPath("voice.zip");
  await download.saveAs(zipPath);
  expect(readFileSync(zipPath).includes(Buffer.from("audio/voice/00001.mp3"))).toBe(true);

  await openAdvanced(page);
  await page.getByRole("button", { name: "Xoá giọng đọc…" }).click();
  await page.getByTestId("confirm-dialog-yes").click();
  await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  await page.getByTestId("import-file").setInputFiles(zipPath);
  await expect(page.getByTestId("app-toast").filter({ hasText: /câu giọng đọc trên mạng/ })).toBeVisible();
  await expect(page.getByTestId("voice-store")).toContainText(/Đã lưu [1-9]\d* câu/, { timeout: 10_000 });
});

async function stubMicPermission(page: Page, state: "granted" | "prompt" | "denied" = "granted") {
  await page.addInitScript((permissionState) => {
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: {
        query: async () => ({
          state: permissionState,
          addEventListener() {},
          removeEventListener() {},
        }),
      },
    });
  }, state);
}

async function speakingSetup(page: Page, heard: string[], recognition: "available" | "unavailable" = "available") {
  await stubBrowser(page);
  await stubRecording(page, { recognition });
  await stubMicPermission(page);
  await page.addInitScript((phrases) => {
    const w = window as unknown as Record<string, unknown>;
    w.__heard = phrases;
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  }, heard);
}

/** Like speakingSetup, but the fake recognition plays a scripted timeline (final phrase, pause, more speech) instead of one phrase per start. */
async function speakingSetupScripted(page: Page, script: { atMs: number; index: number; final: boolean; text: string }[]) {
  await stubBrowser(page);
  await stubMicPermission(page);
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


async function presetSpeakingOn(page: Page) {
  await page.addInitScript(() => {
    const key = "kwankii.settings.v1";
    const current = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    current.speaking = "local";
    current.speakingPrompt = "on";
    localStorage.setItem(key, JSON.stringify(current));
  });
}

async function presetSpeakingPromptOff(page: Page) {
  await page.addInitScript(() => {
    const key = "kwankii.settings.v1";
    const current = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    if (current.speakingPrompt !== "on") current.speakingPrompt = "off";
    localStorage.setItem(key, JSON.stringify(current));
  });
}

async function openPlayerStopped(page: Page, title: string) {
  const card = page.getByTestId(`lesson-${title}`);
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Mở trình phát" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Cài đặt phát" }).click();
  await expect(page.getByTestId("stage-settings-panel")).toBeVisible();
}

test("speaking mode keeps the microphone on through a mid-sentence pause and hears the rest", async ({ page }) => {
  await presetSpeakingOn(page);
  await speakingSetupScripted(page, [
    { atMs: 200, index: 0, final: true, text: "See you" },
    { atMs: 1100, index: 1, final: false, text: "soon" },
    { atMs: 1500, index: 1, final: true, text: "soon" },
  ]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Pause", "See you soon. | Hẹn gặp lại.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Pause").getByRole("button", { name: "Phát", exact: true }).click();

  const feedback = page.getByTestId("speaking-feedback");
  await expect(feedback).toContainText("✓ Máy nghe đúng", { timeout: 15_000 });
  await expect(feedback).toContainText("Máy nghe: “See you soon”");
});

test("speaking mode scores a wrong answer, shows what was heard, saves stats, and can mark the sentence difficult", async ({ page }) => {
  await presetSpeakingOn(page);
  await speakingSetup(page, ["see yo"]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.5");
  await createLesson(page, "Say", "See you soon. | Hẹn gặp lại.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Say").getByRole("button", { name: "Phát", exact: true }).click();

  const feedback = page.getByTestId("speaking-feedback");
  await expect(feedback).toContainText("✗ Chưa đúng", { timeout: 15_000 });
  await expect(feedback).toContainText("Máy nghe: “see yo”");
  await expect(feedback.locator(".speaking-words .miss")).toHaveCount(2);
  await expect(feedback.locator(".speaking-words .ok")).toHaveCount(1);
  await expect(feedback).toContainText("Tốt nhất 33% · 1 lần thử");
  await sheet(page).getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click();
  await expect(page.getByTestId("speaking-summary")).toContainText("0/1");
  await expect(feedback.getByRole("button", { name: "Đánh dấu khó" })).toHaveCount(0);

  // the grade persists to IndexedDB asynchronously; wait for it to land before reloading
  await expect.poll(async () => {
    const store = await readLessonStore(page) as { lessons: { title: string; pairs: { difficult: boolean }[] }[] };
    return store.lessons.find((lesson) => lesson.title === "Say")?.pairs[0].difficult === true;
  }).toBe(true);
  await page.reload();
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("Câu khó · 1 câu")).toBeVisible();
});

test("speaking mode counts only heard answers in the lesson summary", async ({ page }) => {
  await presetSpeakingOn(page);
  await speakingSetup(page, ["good morning", "see you soon", ""]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "Trio", "Good morning. | Chào buổi sáng.\nSee you soon. | Hẹn gặp lại.\nHave a nice day. | Chúc ngày tốt lành.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Trio").getByRole("button", { name: "Phát", exact: true }).click();
  await gradeOk(page, 3);
  await expect(page.getByTestId("speaking-summary")).toContainText("Bạn nói đúng 2/2 câu", { timeout: 30_000 });
  await expect(page.getByTestId("speaking-feedback")).toContainText("Không nghe thấy gì");
  await expect(page.getByTestId("speaking-feedback").getByTestId("silent-hint")).toContainText("không tính điểm");
});

test("a microphone failure mid-lesson forces self-grading for that sentence and offers an inline retry", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
    let starts = 0;
    class FakeRecognition {
      lang = ""; continuous = false; interimResults = false; processLocally?: boolean;
      onresult: ((event: unknown) => void) | null = null; onerror: ((event: { error: string }) => void) | null = null; onend: (() => void) | null = null;
      static available = async () => "available";
      static install = async () => true;
      private timer: number | undefined;
      start() {
        starts += 1;
        if (starts === 1) {
          this.timer = window.setTimeout(() => this.onerror?.({ error: "not-allowed" }), 200);
        } else {
          this.timer = window.setTimeout(() => {
            this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "see you soon" } }] });
          }, 200);
        }
      }
      stop() { window.clearTimeout(this.timer); window.setTimeout(() => this.onend?.(), 10); }
      abort() { this.stop(); }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: FakeRecognition, configurable: true, writable: true });
  });
  await presetSpeakingOn(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "MicFail", "Good morning. | Chào buổi sáng.\nSee you soon. | Hẹn gặp lại.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-MicFail").getByRole("button", { name: "Phát", exact: true }).click();

  // The failed sentence gets the self-grade row instead of drifting past ungraded, and says why.
  await expect(page.getByTestId("self-grade")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("mic-failure-feedback")).toContainText("Lỗi micro — chưa chấm được");
  // ADR 0056: one plain sentence at the self-grade block says what to tap.
  await expect(page.getByTestId("mic-failure-feedback")).toContainText("Máy không nghe được. Bạn tự bấm Ổn nếu thấy mình nói đúng, bấm Chưa ổn nếu chưa đúng.");
  await expect(page.getByTestId("speaking-feedback")).not.toContainText("Máy nghe");
  await expect(page.locator(".toast")).toContainText("Lượt này chuyển sang tự chấm");

  // Retry inline: permission re-asked, speaking restored for the next sentence.
  await page.getByTestId("mic-retry").click();
  await expect(page.locator(".toast")).toContainText("Micro đã bật lại cho các câu sau.");
  await expect(page.getByTestId("mic-failure-feedback")).toHaveCount(0);

  await sheet(page).getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(page.getByTestId("speaking-feedback")).toContainText("✓ Máy nghe đúng", { timeout: 20_000 });
  await sheet(page).getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click();
  // Only the heard sentence counts toward the speaking tally; the mic-failed one was self-graded, not machine-scored.
  await expect(page.getByTestId("speaking-summary")).toContainText("Bạn nói đúng 1/1 câu", { timeout: 20_000 });
  await expect(page.getByText("2 câu ổn")).toBeVisible();
});

test("speaking mode in the playback sheet needs consent without on-device recognition, asks for the microphone, and stays off when refused", async ({ page }) => {
  await speakingSetup(page, [], "unavailable");
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "SheetSpeak", "Good morning. | Chào buổi sáng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await openPlayerStopped(page, "SheetSpeak");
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

test("speaking mode group is hidden in the playback sheet when the browser has no speech recognition", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page, { recognition: "none" });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
  await createLesson(page, "NoRec", "One. | Một.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await openPlayerStopped(page, "NoRec");
  await expect(page.getByLabel("Bật chế độ nói")).toHaveCount(0);
  await expect(page.getByTestId("speaking-settings-group")).toHaveCount(0);
});

test("Settings page no longer offers speaking mode", async ({ page }) => {
  await speakingSetup(page, []);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await expect(page.getByLabel("Bật chế độ nói")).toHaveCount(0);
  await expect(page.getByText("Chế độ nói")).toHaveCount(0);
});

test("first listen asks in-app about the microphone and accepting enables speaking then plays", async ({ page }) => {
  await speakingSetup(page, ["good morning"]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "AskYes", "Good morning. | Chào buổi sáng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-AskYes").getByRole("button", { name: "Phát", exact: true }).click();
  await expect(page.getByTestId("speaking-prompt")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("speaking-prompt-on").click();
  await expect(page.getByTestId("speaking-feedback")).toContainText("Máy nghe đúng", { timeout: 15_000 });
  await expect.poll(async () => page.evaluate(() => (JSON.parse(localStorage.getItem("kwankii.settings.v1") ?? "{}") as Record<string, unknown>).speakingPrompt)).toBe("on");
});

test("first listen declining the microphone plays normally and never asks again", async ({ page }) => {
  await speakingSetup(page, ["good morning"]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "AskNo", "Good morning. | Chào buổi sáng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-AskNo").getByRole("button", { name: "Phát", exact: true }).click();
  await expect(page.getByTestId("speaking-prompt")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("speaking-prompt-off").click();
  await expect(sheet(page).getByTestId("self-grade")).toBeVisible({ timeout: 15_000 });
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await page.getByTestId("lesson-AskNo").getByRole("button", { name: "Phát", exact: true }).click();
  await expect(page.getByTestId("speaking-prompt")).toHaveCount(0);
  await expect(sheet(page).getByTestId("self-grade")).toBeVisible({ timeout: 15_000 });
});

test("toggling speaking in the playback sheet persists on", async ({ page }) => {
  await speakingSetup(page, ["one"]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "SheetOn", "One. | Một.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await openPlayerStopped(page, "SheetOn");
  await page.getByLabel("Bật chế độ nói").check();
  await expect(page.getByLabel("Bật chế độ nói")).toBeChecked();
  await expect.poll(async () => page.evaluate(() => (JSON.parse(localStorage.getItem("kwankii.settings.v1") ?? "{}") as Record<string, unknown>).speakingPrompt)).toBe("on");
  await page.getByLabel("Bật chế độ nói").uncheck();
  await expect(page.getByLabel("Bật chế độ nói")).not.toBeChecked();
});

test("offline: tabs still switch, lessons still load and play", async ({ page, context }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "Offline", "One. | Một.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  // lessons persist to IndexedDB asynchronously; wait for the write to land before reloading
  await expect.poll(async () => (await readLessonStore(page)).lessons.some((lesson) => lesson.title === "Offline")).toBe(true);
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
  await page.getByTestId("lesson-Offline").getByRole("button", { name: "Phát", exact: true }).click();
  await gradeOk(page, 1);
  await expect(page.getByRole("dialog").getByText("Xong bài!")).toBeVisible({ timeout: 15_000 });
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
    const cache = await caches.open((await caches.keys()).find((k) => k.startsWith("kwantalk-shell-")) ?? "kwantalk-shell-v1");
    await cache.put("/settings", new Response('<html><body><h1>STALE</h1><script src="/_next/static/chunks/gone-from-an-old-build.js"></script></body></html>', { headers: { "content-type": "text/html" } }));
  });
  await page.reload();
  await expect.poll(() => page.evaluate(async () => (await (await caches.open((await caches.keys()).find((k) => k.startsWith("kwantalk-shell-")) ?? "kwantalk-shell-v1")).match("/settings"))?.text() ?? ""), { timeout: 15_000 }).not.toContain("STALE");
  const missing = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find((k) => k.startsWith("kwantalk-shell-")) ?? "kwantalk-shell-v1");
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
  await seedWorker(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)").fill("https://voice.test");
  await page.getByLabel("Mã của app (app key — mã riêng của bạn, đừng chia sẻ)").fill("secret-key");
  await page.getByLabel("Bật giọng đọc trên mạng").check();
  await page.getByLabel("Giọng tiếng Anh").selectOption({ label: "Luna (Giọng trên mạng) (en-US)" });
  await setPauseScale(page, "0.1");
  await createLesson(page, "Trip", "Good morning. | Chào buổi sáng.\nSee you soon. | Hẹn gặp lại.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  // the draft preview may have cached the sentences already; clear the store for a clean count
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await expect(page.getByTestId("voice-store")).toContainText(/Đã lưu \d+ câu/, { timeout: 10_000 });
  if (!(await page.getByTestId("voice-store").innerText()).includes("Đã lưu 0 câu")) {
    await page.getByRole("button", { name: "Xoá giọng đọc…" }).click();
    await page.getByTestId("confirm-dialog-yes").click();
    await expect(page.getByTestId("voice-store")).toContainText("Đã lưu 0 câu", { timeout: 10_000 });
  }
  desktopCalls.length = 0;
  await gotoTab(page, "Thư viện");
  await openLessonMenu(page.getByTestId("lesson-Trip"));
  await page.getByTestId("lesson-Trip").getByTestId("lesson-menu-download").click();
  await expect(page.getByTestId("app-toast")).toContainText(/Đã tải 4 câu|Downloaded 4 sentences/);
  await gotoTab(page, "Cài đặt");
  await page.getByLabel("Kèm cả âm thanh giọng đọc đã tải về máy (để nghe không cần mạng)").check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Tải một bản sao bài học xuống máy (gồm bài và tiến độ)" }).click()]);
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
  await expect(mobile.getByText(/giọng đọc trên mạng/)).toBeVisible();

  await mobile.goto("/settings");
  await mobile.waitForLoadState("networkidle");
  await expect(mobile.getByLabel("Giọng tiếng Anh")).toHaveValue("cloud:luna", { timeout: 10_000 });

  // ADR 0037/0182: no valid Worker on the phone, so there is no Cloudflare card
  // or Advanced tier at all (the imported cloud voice choice still applies).
  await expect(mobile.getByTestId("cf-toggle")).toHaveCount(0);
  await expect(mobile.locator("#settings-cloud")).toHaveCount(0);
  await expect(mobile.getByLabel("Bật giọng đọc trên mạng")).toHaveCount(0);
  await setPauseScale(mobile, "0.1");

  await phone.setOffline(true);
  await gotoTab(mobile, "Thư viện");
  await mobile.getByTestId("lesson-Trip").getByRole("button", { name: "Phát", exact: true }).click();
  await gradeOk(mobile, 2);
  await expect(mobile.getByRole("dialog").getByText("Xong bài!")).toBeVisible({ timeout: 15_000 });
  // 2 sentences x 2 English repeats, all from stored clips; the browser voice only spoke Vietnamese
  expect(await mobile.evaluate(() => (window as unknown as { __audioPlays: number }).__audioPlays)).toBe(4);
  expect((await spoken(mobile)).filter((line) => line.startsWith("en-US"))).toEqual([]);
  expect(phoneCalls).toEqual([]);
  await expect(mobile.getByText(/Giọng đám mây lỗi/)).toHaveCount(0);

  // a sentence that is not stored falls back to the browser voice without a warning
  await mobile.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await gotoTab(mobile, "Cài đặt");
  await mobile.getByRole("button", { name: "Nghe thử" }).first().click();
  await expect.poll(async () => (await spoken(mobile)).filter((line) => line.startsWith("en-US")).length).toBe(1);
  await expect(mobile.getByText(/Giọng đám mây lỗi/)).toHaveCount(0);
  await phone.close();
});

test("the Worker moves to a phone through a QR link, after asking, and the secret leaves the address bar", async ({ page, browser }) => {
  await stubBrowser(page);
  // the QR row only appears once a valid Worker is saved, so seed one instead of typing it in
  await seedWorker(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Chuyển sang điện thoại bằng mã QR" }).click();
  await expect(page.getByTestId("cloud-qr").locator("svg")).toBeVisible();
  await page.getByRole("button", { name: "Ẩn mã QR" }).click();
  await expect(page.getByTestId("cloud-qr")).toHaveCount(0);

  const fragment = Buffer.from(JSON.stringify({ u: "https://voice.test", k: "secret-key" })).toString("base64url");
  const phone = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const mobile = await phone.newPage();
  await stubBrowser(mobile);

  await mobile.goto(`/settings#cloud=${fragment}`);
  await expect.poll(() => mobile.evaluate(() => window.location.hash)).toBe("");
  await mobile.getByTestId("confirm-dialog").getByRole("button", { name: /huỷ|cancel/i }).click();
  // refused: nothing was saved, so no Cloudflare card renders (ADR 0037/0182)
  await expect(mobile.getByTestId("cf-toggle")).toHaveCount(0);
  await expect(mobile.locator("#settings-cloud")).toHaveCount(0);

  await mobile.goto("/");
  await mobile.goto(`/settings#cloud=${fragment}`);
  await mobile.getByTestId("confirm-dialog-yes").click();
  await mobile.getByTestId("cf-toggle").click();
  await expect(mobile.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)")).toHaveValue("https://voice.test");
  await expect(mobile.getByLabel("Mã của app (app key — mã riêng của bạn, đừng chia sẻ)")).toHaveValue("secret-key");
  await expect(mobile.getByLabel("Bật giọng đọc trên mạng")).toBeChecked();
  expect(await mobile.evaluate(() => window.location.href)).not.toContain("secret");

  // a broken link is ignored
  await mobile.goto("/");
  await mobile.goto("/settings#cloud=not-base64-json");
  await expect.poll(() => mobile.evaluate(() => window.location.hash)).toBe("");
  await phone.close();
});

async function markDifficult(page: Page, title: string, count: number) {
  // ADR 0064: writes are debounced 400ms, so poll IndexedDB until the lesson lands.
  await expect.poll(async () => (await readLessonStore(page)).lessons.some((item) => item.title === title)).toBe(true);
  const store = await readLessonStore(page) as { lessons: { title: string; pairs: { difficult: boolean }[] }[] };
  const lesson = store.lessons.find((item) => item.title === title);
  if (lesson) lesson.pairs.forEach((pair, index) => { if (index < count) pair.difficult = true; });
  await putLessonStore(page, store);
  await page.reload();
  await gotoTab(page, "Thư viện");
}

const storedPairs = async (page: Page) => {
  const store = await readLessonStore(page) as { lessons: { sample?: boolean; pairs: { english: string; review?: { step: number; due: number }; stats?: { attempts: number } }[] }[] };
  return (store.lessons ?? []).filter((lesson) => !lesson.sample).flatMap((lesson) => lesson.pairs);
};

test("practice mic gate retries permission and still waits for ready", async ({ page }) => {
  await presetSpeakingOn(page);
  await speakingSetup(page, ["Good morning."]);
  await stubMicPermission(page, "prompt");
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Mic gate", "Good morning. | Chào buổi sáng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Mic gate", 1);
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });
  await expect(session.getByTestId("practice-mic-gate")).toBeVisible();
  await expect(session.getByTestId("practice-ready")).toHaveCount(0);
  await session.getByTestId("practice-mic-gate-retry").click();
  await expect(session.getByTestId("practice-mic-gate")).toHaveCount(0);
  await expect(session.getByTestId("practice-ready")).toBeVisible();
  await session.getByTestId("practice-ready").click();
  await expect(session.getByTestId("practice-summary")).toBeVisible({ timeout: 15_000 });
});

test("practice mic gate skip keeps the model answer without listening", async ({ page }) => {
  await presetSpeakingOn(page);
  await speakingSetup(page, []);
  await stubMicPermission(page, "denied");
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Mic deny", "Good morning. | Chào buổi sáng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Mic deny", 1);
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });
  await expect(session.getByTestId("practice-mic-gate")).toBeVisible();
  await session.getByTestId("practice-mic-gate-skip").click();
  await expect(session.getByTestId("practice-mic-override-ok")).toBeVisible();
  await expect(session.getByTestId("practice-seconds-left")).toHaveCount(0);
  expect((await spoken(page)).some((line) => line.startsWith("en-US"))).toBe(true);
});

test("practice with speaking mode: retries, model answer, schedule, and the queue comes back when due", async ({ page }) => {
  // first sentence: wrong, then right; second: wrong three times
  await presetSpeakingOn(page);
  await speakingSetup(page, ["good evening", "good morning", "see", "see me", "you soon see"]);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Daily", "Good morning. | Chào buổi sáng.\nSee you soon. | Hẹn gặp lại.\nThank you. | Cảm ơn.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Daily", 2);
  await expect(page.getByText("Câu khó · 2 câu")).toBeVisible();

  await gotoTab(page, "Học");
  await expect(page.getByTestId("hard-count")).toHaveText("Ôn 2 câu khó");
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  // ADR 0057: fake recognizer answers in ~200ms, so seconds line exists briefly during listening — observe it.
  await page.evaluate(() => {
    const w = window as unknown as { __seenSeconds: string[] };
    w.__seenSeconds = [];
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="practice-seconds-left"]');
      if (el?.textContent && !w.__seenSeconds.includes(el.textContent)) w.__seenSeconds.push(el.textContent);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });
  await expect(session.getByText("Chào buổi sáng.")).toBeVisible();
  // ADR 0095: nothing is listened to (and no countdown runs) until the learner taps sẵn sàng.
  await expect(session.getByTestId("practice-ready")).toHaveText("Tôi đã sẵn sàng");
  await expect(session.getByTestId("practice-seconds-left")).toHaveCount(0);
  await session.getByTestId("practice-ready").click();
  // first attempt is heard as "good evening" (wrong) — the retry parks on the ready button, no countdown.
  await expect(session.getByTestId("practice-ready")).toHaveText("Nghe tôi nói lại (vẫn câu này)", { timeout: 15_000 });
  await expect(session.getByTestId("practice-seconds-left")).toHaveCount(0);
  await session.getByTestId("practice-ready").click();
  await expect(session.getByTestId("practice-feedback")).toContainText("Máy nghe đúng", { timeout: 15_000 });
  await expect(session.getByText("Hẹn gặp lại.")).toBeVisible({ timeout: 10_000 });
  await session.getByTestId("practice-ready").click();
  // ADR 0095: retries are user-paced too — the same sentence, only after tapping again.
  await expect(session.getByTestId("practice-ready")).toHaveText("Nghe tôi nói lại (vẫn câu này)", { timeout: 15_000 });
  await expect(session.getByTestId("practice-seconds-left")).toHaveCount(0);
  await session.getByTestId("practice-ready").click();
  await expect(session.getByTestId("practice-ready")).toHaveText("Nghe tôi nói lại (vẫn câu này)", { timeout: 15_000 });
  await session.getByTestId("practice-ready").click();
  // ADR 0097: 3 wrong mic tries no longer auto-schedules from the machine score.
  // The learner parks on the answer phase and self-grades over the machine verdict.
  const overrideHint = session.getByTestId("practice-mic-override-hint");
  await expect(overrideHint).toBeVisible({ timeout: 15_000 }); // why: machine mishears accents/bad mics
  await expect(overrideHint).toContainText("Máy nghe sai?");
  await expect(session.getByTestId("practice-grade-hint")).toHaveText("Ổn: hẹn ôn xa hơn lần trước · Chưa ổn: lùi hai bậc, gặp lại sớm hơn");
  await expect(session.getByTestId("practice-mic-override-ok")).toHaveText("Ổn");
  await expect.poll(async () => (await storedPairs(page))[1].review).toBeUndefined(); // nothing scheduled yet
  await session.getByTestId("practice-mic-override-ok").click();
  await expect(session.getByTestId("practice-summary")).toHaveText("Đã ôn 2 câu · Ổn 2", { timeout: 15_000 });

  // the model answer was spoken after each sentence
  const english = (await spoken(page)).filter((line) => line.startsWith("en-US"));
  expect(english).toEqual(["en-US@en-a:Good morning.", "en-US@en-a:See you soon."]);
  // ADR 0097: the override click can land before the debounced save flushes the
  // third attempt record — poll the persisted store instead of reading it once.
  await expect.poll(async () => (await storedPairs(page))[1].stats?.attempts, { timeout: 10_000 }).toBe(3);
  const pairs = await storedPairs(page);
  // ADR 0057: plain-words seconds were shown while listening (observed above).
  const seenSeconds = await page.evaluate(() => (window as unknown as { __seenSeconds: string[] }).__seenSeconds);
  expect(seenSeconds.some((text) => /^Còn \d+ giây$/.test(text))).toBe(true);
  const now = Date.now();
  expect(pairs[0].review?.step).toBe(1);
  expect(pairs[0].stats?.attempts).toBe(2);
  expect(pairs[1].stats?.attempts).toBe(3);
  expect(pairs[0].review!.due).toBeGreaterThan(now + 55 * 60_000);
  expect(pairs[0].review!.due).toBeLessThan(now + 65 * 60_000);
  // ADR 0097: self-grading Ổn over the machine's 3 misses schedules far (~1h, step 1), not the machine's 10 minutes.
  expect(pairs[1].review!.due).toBeGreaterThan(now + 55 * 60_000);
  expect(pairs[1].review!.due).toBeLessThan(now + 65 * 60_000);
  expect(pairs[1].review?.step).toBe(1);
  expect(pairs[2].review).toBeUndefined();

  await session.getByRole("button", { name: "Về Cài đặt" }).click();
  await gotoTab(page, "Học");
  // ADR 0097: both sentences ended Ổn (step 1, due ~1h out), so no difficult
  // sentence is due right now — the hard-count chip is absent until then.
  await expect(page.getByTestId("hard-count")).toHaveCount(0);

  await page.clock.setFixedTime(now + 2 * 3600_000);
  await page.reload();
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  // Both are due again; the earlier-due first sentence leads the queue.
  await expect(page.getByRole("dialog", { name: "Ôn tập" }).getByText("Chào buổi sáng.")).toBeVisible();
});

test("practice without speaking mode: reveal, hear the model, and grade yourself", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Self", "Good night. | Chúc ngủ ngon.\nWelcome. | Chào mừng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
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
  await expect.poll(async () => (await spoken(page)).includes("en-US@en-a:Good night.")).toBe(true);
  await expect(session.getByTestId("practice-grade-hint")).toHaveText("Ổn: hẹn ôn xa hơn lần trước · Chưa ổn: lùi hai bậc, gặp lại sớm hơn"); // ADR 0084: not permanent, intervals from review.ts
  await session.getByRole("button", { name: "Ổn", exact: true }).click();

  await expect(session.getByText("Chào mừng.")).toBeVisible();
  await session.getByRole("button", { name: "Xem đáp án" }).click();
  await session.getByRole("button", { name: "Chưa ổn" }).click();
  await expect(session.getByTestId("practice-summary")).toHaveText("Đã ôn 2 câu · Ổn 1");
  await expect(session.getByTestId("practice-continue-cta")).toHaveText("Về trang Học");
  await expect.poll(async () => JSON.stringify((await storedPairs(page)).map((pair) => pair.review?.step))).toBe(JSON.stringify([1, 0]));
  const pairs = await storedPairs(page);
  expect(pairs.every((pair) => pair.stats === undefined)).toBe(true);

  // marking a scheduled sentence difficult again puts it straight back in the queue
  await session.getByRole("button", { name: "Về Cài đặt" }).click();
  {
    const store = await readLessonStore(page) as { lessons: { title: string; pairs: { difficult: boolean; review?: unknown }[] }[] };
    const lesson = store.lessons.find((item) => item.title === "Self");
    if (lesson) {
      lesson.pairs[0].difficult = true;
      delete lesson.pairs[0].review;
    }
    await putLessonStore(page, store);
  }
  await page.reload();
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  await expect(page.getByRole("dialog", { name: "Ôn tập" }).getByText("Chúc ngủ ngon.")).toBeVisible();
});

test("practice session size: 5 chosen in Settings caps the session, 20 on the done screen applies only to the next session (ADR 0090)", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Size", "One. | Một.\nTwo. | Hai.\nThree. | Ba.\nFour. | Bốn.\nFive. | Năm.\nSix. | Sáu.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Size", 6);
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("radio", { name: "5 câu" }).click();
  await expect(page.getByRole("radio", { name: "5 câu" })).toHaveAttribute("aria-checked", "true");
  // ADR 0091: the review row hint must name the chosen size, not a stale fixed 10
  await expect(page.locator(".setting-row", { hasText: "Bắt đầu ôn tập" })).toContainText("Ôn tối đa 5 câu");
  expect(await page.evaluate(() => localStorage.getItem("kwankii.practice.v1"))).toContain('"sessionSize":5');
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });
  // 6 due sentences but the chosen size caps this session at 5
  await expect(session.getByTestId("practice-progress")).toHaveText("Câu 1/5");
  await expect(session.getByTestId("practice-progress-bar")).toHaveAttribute("aria-valuemax", "5");
  for (let i = 0; i < 5; i += 1) await session.getByTestId("practice-skip").click();
  await expect(session.getByTestId("practice-summary")).toBeVisible({ timeout: 10_000 });
  // resizing on the done screen does not reshape the finished session's items
  await session.getByRole("radio", { name: "20 câu" }).click();
  await expect(session.getByTestId("practice-progress-bar")).toHaveAttribute("aria-valuemax", "5");
  expect(await page.evaluate(() => localStorage.getItem("kwankii.practice.v1"))).toContain('"sessionSize":20');
  await session.getByTestId("practice-continue-cta").click();
  // skipped sentences are still due: the restarted session now takes all 6
  await expect(session.getByTestId("practice-progress")).toHaveText("Câu 1/6", { timeout: 10_000 });
});

test("practice skip: progress bar advances without grading or recording an attempt for the skipped sentence", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await createLesson(page, "Skip", "Good night. | Chúc ngủ ngon.\nWelcome. | Chào mừng.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Skip", 2);
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  const session = page.getByRole("dialog", { name: "Ôn tập" });

  await expect(session.getByText("Chúc ngủ ngon.")).toBeVisible();
  const bar = session.getByTestId("practice-progress-bar");
  await expect(bar).toHaveAttribute("aria-valuenow", "1");
  await expect(bar).toHaveAttribute("aria-valuemax", "2");
  await expect(session.getByTestId("practice-progress")).toHaveText("Câu 1/2");
  const skip = session.getByTestId("practice-skip");
  await expect(skip).toBeVisible();
  const box = await skip.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(48);

  await skip.click();
  await expect(session.getByText("Chào mừng.")).toBeVisible({ timeout: 10_000 });
  await expect(bar).toHaveAttribute("aria-valuenow", "2");
  await expect(session.getByTestId("practice-progress")).toHaveText("Câu 2/2");

  await session.getByRole("button", { name: "Xem đáp án" }).click();
  await session.getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(session.getByTestId("practice-summary")).toHaveText("Đã ôn 1 câu · Ổn 1", { timeout: 10_000 });
  await expect(bar).toHaveAttribute("aria-valuenow", "2");
  // the skipped sentence is still due: one contextual primary CTA continues into a fresh session from it
  await expect(session.getByTestId("practice-remaining-due")).toHaveText("Còn 1 câu tới hạn ôn.");
  const continueCta = session.getByTestId("practice-continue-cta");
  await expect(continueCta).toHaveText("Ôn tiếp câu tới hạn");
  await expect(session.getByTestId("practice-secondary-cta")).toHaveText("Về trang Học");
  const ctaBox = await continueCta.boundingBox();
  expect(ctaBox?.height).toBeGreaterThanOrEqual(52);
  await continueCta.click();
  await expect(session.getByText("Chúc ngủ ngon.")).toBeVisible({ timeout: 10_000 });
  await expect(session.getByTestId("practice-progress")).toHaveText("Câu 1/1");
  await expect(session.getByTestId("practice-summary")).toHaveCount(0);
  // grading the last due sentence leaves nothing due: the CTA becomes "Về trang Học"
  await session.getByRole("button", { name: "Xem đáp án" }).click();
  await session.getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(session.getByTestId("practice-summary")).toHaveText("Đã ôn 1 câu · Ổn 1", { timeout: 10_000 });
  await expect(session.getByTestId("practice-continue-cta")).toHaveText("Về trang Học");
  // the close button stays as the secondary exit
  await expect(session.getByRole("button", { name: "Về Cài đặt" })).toBeVisible();
  await session.getByTestId("practice-continue-cta").click();
  await expect(page).toHaveURL("/", { timeout: 10_000 });
  await expect.poll(async () => (await storedPairs(page))[0]?.review?.step).toBe(1);
  const pairs = await storedPairs(page);
  expect(pairs[0].review?.step).toBe(1); // graded in the continuation session, not by the skip
  expect(pairs[0].stats).toBeUndefined();
  expect(pairs[1].review?.step).toBe(1);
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
  await page.goto(`/settings#feed=${fragment}`);
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");
  await page.getByTestId("confirm-dialog").getByRole("button", { name: /huỷ|cancel/i }).click();
  await expect(page.getByTestId("feed-setting")).toHaveCount(0);

  await page.goto("/");
  await page.goto(`/settings#feed=${fragment}`);
  await page.getByTestId("confirm-dialog-yes").click();
  await expect(page.getByTestId("feed-setting")).toContainText("feed.test");
  expect(await page.evaluate(() => window.location.href)).not.toContain("feed-token");

  // Thêm bài → Cách khác lists the lessons that are valid, newest source data, and sends the token
  await gotoTab(page, "Nhập");
  await openImportAdvanced(page);
  await expect(page.getByTestId("feed-item-job-1")).toBeVisible();
  await expect(page.getByTestId("feed-item-job-2")).toBeVisible();
  await expect(page.getByTestId("feed-item-bad")).toHaveCount(0);
  expect(state.requests[0]).toEqual({ auth: "Bearer feed-token", ifNoneMatch: null });

  // importing one makes an ordinary lesson with its sentence pairs
  await page.getByTestId("feed-item-job-1").getByRole("button", { name: "Thêm vào thư viện" }).click();
  await expect(page.getByTestId("feed-item-job-1")).toHaveCount(0);
  await gotoTab(page, "Thư viện");
  await expect(page.getByText("2 bài học")).toBeVisible();
  const lesson = page.getByTestId("lesson-Meta launches an AI helper");
  await openLessonMenu(lesson);
  await lesson.getByRole("button", { name: "Sửa câu", exact: true }).click();
  await expect(lesson.getByLabel("Sửa câu Việt 2")).toHaveValue("Nó có thể quản lý email.");
  await expect(page.getByTestId("feed-item-job-1")).toHaveCount(0);

  // deleting the lesson does not bring the feed item back, even after a refresh
  await openLessonMenu(lesson);
  await lesson.getByRole("button", { name: "Xóa bài" }).click();
  await lesson.getByTestId("delete-confirm").getByRole("button", { name: "Xóa bài" }).click();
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
  await expect(page.getByText("3 bài học")).toBeVisible();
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
  await page.goto(`/settings#feed=${fragment}`);
  await page.getByTestId("confirm-dialog-yes").click();
  await gotoTab(page, "Nhập");
  await openImportAdvanced(page);
  await page.getByTestId("feed-item-job-9").getByRole("button", { name: "Thêm vào thư viện" }).click();
  await gotoTab(page, "Cài đặt");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Tải một bản sao bài học xuống máy (gồm bài và tiến độ)" }).click()]);
  const backup = testInfo.outputPath("feed-backup.json");
  await download.saveAs(backup);
  const restored = JSON.parse(readFileSync(backup, "utf8")) as { lessons: { source?: unknown }[] };
  expect(restored.lessons.find((lesson) => lesson.source)?.source).toEqual({ feed: "feed:feed.test", item: "job-9" });

  // a fresh browser that has the source but not the imported list: the restored lesson hides the item
  await page.evaluate(() => localStorage.removeItem("kwankii.feeds.imported.v1"));
  await page.waitForTimeout(600); // ADR 0064: let the debounced import write land before clearing IDB, or it resurrects the lesson
  await clearLessonStore(page);
  await page.reload();
  await gotoTab(page, "Nhập");
  // FeedSection is a technical tool: it stays behind “Tuỳ chọn nâng cao” (ADR 0056), unlike the source tabs.
  await openImportAdvanced(page);
  await expect(page.getByTestId("feed-item-job-9")).toBeVisible();
  await gotoTab(page, "Cài đặt");
  await page.getByTestId("import-file").setInputFiles(backup);
  await expect(page.getByText(/Đã lấy 2 bài từ bản sao bài học đã lưu/)).toBeVisible();
  await gotoTab(page, "Nhập");
  await openImportAdvanced(page);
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
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  expect(await lockState(page)).toEqual([]);

  await gotoTab(page, "Thư viện");
  await page.getByTestId("lesson-Awake").getByRole("button", { name: "Phát", exact: true }).click();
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
  await page.getByTestId("lesson-Awake").getByRole("button", { name: /Tiếp tục|Phát/ }).click();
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
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  await markDifficult(page, "Hold", 1);
  await gotoTab(page, "Cài đặt");
  await openAdvanced(page);
  await page.getByRole("button", { name: "Bắt đầu ôn tập" }).click();
  await expect.poll(() => lockState(page)).toEqual(["held"]);
  await expect(page.getByRole("dialog", { name: "Ôn tập" }).getByRole("button", { name: "Đóng ôn tập" })).toContainText("Đóng");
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
  await seedWorker(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await openAdvanced(page);
  await page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)").fill("https://voice.test");
  await page.getByLabel("Mã của app (app key — mã riêng của bạn, đừng chia sẻ)").fill("secret-key");
  await page.getByLabel("Bật giọng đọc trên mạng").check();
}

test("pasting the Discord lesson is split and cleaned by rules alone, with no AI button when the cloud voice is off", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill(DISCORD_PASTE);
  await page.getByTestId("import-parse-btn").click();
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
  await openImportAdvanced(page);
  await expect(page.getByRole("button", { name: "Trau chuốt" })).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Nhờ AI kiểm tra" })).toHaveCount(0);

  // a fine line gets no suggestion
  await page.getByRole("button", { name: "Trau chuốt" }).first().click();
  await expect(page.getByTestId("review-note")).toContainText("không thấy gì cần sửa");
  await expect(page.getByTestId(/^suggestion-/)).toHaveCount(0);

  // the second line's suggestion appears beside it and changes nothing yet
  await page.getByRole("button", { name: "Trau chuốt" }).nth(1).click();
  expect(state.calls).toHaveLength(2);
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
  await openImportAdvanced(page);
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
  await page.getByLabel("Bật giọng đọc trên mạng").uncheck();
  await gotoTab(page, "Nhập");
  await page.getByLabel("Câu cần học").fill("Good morning. | Chào buổi sáng.");
  await page.getByTestId("import-parse-btn").click();
  await page.locator("#lesson-title").fill("Again");
  await openImportAdvanced(page);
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
  await page.getByLabel("Bật giọng đọc trên mạng").uncheck();

  await gotoTab(page, "Nhập");
  await page.getByLabel("Câu cần học").fill("I very hungry. | Tôi rất đói.\nGood night. | Chúc ngủ ngon.");
  await page.getByTestId("import-parse-btn").click();
  await page.locator("#lesson-title").fill("Polish rows");
  await openImportAdvanced(page);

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
  await expect(card.getByText("Mẫu", { exact: true })).toBeVisible();
  // ADR 0072: pill wording changed Học->Phát (visible triangle + word) — the
  // accessible name follows the visible label; action unchanged.
  await expect(card.getByRole("button", { name: "Phát", exact: true })).toBeVisible();
  await expect(card.locator("button.lib-play svg")).toHaveCount(1);
  await expect(card.locator("button.lib-play")).toContainText("Phát");
  // ADR 0072 at 390px: the widened pill must not overlap the ⋯ menu button
  // and the card must not overflow horizontally.
  await page.setViewportSize({ width: 390, height: 844 });
  const playBox = await card.locator("button.lib-play").boundingBox();
  const dotsBox = await card.getByRole("button", { name: "Tùy chọn khác" }).boundingBox();
  expect(playBox!.x + playBox!.width).toBeLessThanOrEqual(dotsBox!.x);
  expect(playBox!.height).toBeGreaterThanOrEqual(48);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(card.getByRole("button", { name: "Mở trình phát" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Sửa câu", exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Xóa bài" })).toHaveCount(0);

  await expect(card.getByTestId("sample-remove")).toHaveCount(0);
  await openLessonMenu(card);
  await expect(card.getByRole("button", { name: "Sửa câu" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Quản lý nhãn" })).toHaveCount(0);
  await expect(card.getByTestId("sample-remove")).toBeVisible();
  await expect(card.getByRole("button", { name: "+ Nhãn" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Mở trình phát" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Xóa bài" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Nghe bản gốc" })).toHaveCount(0);

  // Escape closes the menu and returns focus to its button
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "Sửa câu" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Tùy chọn khác" })).toBeFocused();

  await openLessonMenu(card);
  await card.getByRole("button", { name: "Sửa câu" }).click();
  await expect(card.getByLabel("Sửa câu Anh 1")).toBeVisible();
  // ADR 0076: pair-tools icons come from the shared set at 20px (no raw glyphs),
  // and the tile classification label is visible text — not only a hover title.
  await expect(card.locator(".lib-tile-label")).toBeVisible();
  await expect(card.locator(".lib-tile-label")).toHaveText("Văn bản");
  const toolIcons = card.locator(".pair-tools button svg");
  await expect(toolIcons).not.toHaveCount(0);
  for (let i = 0; i < (await toolIcons.count()); i++) {
    const box = await toolIcons.nth(i).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(19);
    expect(box!.width).toBeLessThanOrEqual(21);
    expect(box!.height).toBeGreaterThanOrEqual(19);
    expect(box!.height).toBeLessThanOrEqual(21);
  }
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

  await page.getByRole("radio", { name: "Đang học dở" }).click();
  await expect(page.getByTestId("lesson-Alpha lesson")).toBeVisible();
  await expect(page.getByTestId("lesson-Beta lesson")).toHaveCount(0);
  await expect(page.getByTestId("lesson-Done lesson")).toHaveCount(0);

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

// ADR 0083: Thư viện filter/sort/search choices are remembered in
// kwankii.library.v1 across visits (same prefs pattern as Lịch ôn, ADR 0079).
// Lý do: người dùng lâu năm quen mở Thư viện là thấy ngay "chưa xong + khó +
// sắp xếp theo tên" — không phải lọc lại từ đầu mỗi lần vào. First visit
// (no key) still opens with the historical defaults.
test("library filters, sort and search are remembered across visits (ADR 0083)", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  const pair = (id: string, en: string, vi: string, difficult = false) => ({ id, english: en, vietnamese: vi, difficult });
  await page.addInitScript((lessons) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
    // No library prefs key: first visit must open with defaults. Set-once so
    // the reload below does not wipe the remembered choices.
    if (!localStorage.getItem("kwankii.library.v1")) localStorage.removeItem("kwankii.library.v1");
  }, [
    { id: "done-hard", title: "Zulu done hard", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: true, tags: [], pairs: [pair("dh-1", "Hard one.", "Câu khó.", true)] },
    { id: "wip-hard", title: "Alpha wip hard", createdAt: "2026-12-03T00:00:00.000Z", currentIndex: 1, completed: false, tags: [], pairs: [pair("wh-1", "Hard two.", "Câu khó hai.", true), pair("wh-2", "Easy tail.", "Câu đuôi dễ.")] },
    { id: "wip-easy", title: "Mid wip easy", createdAt: "2026-12-02T00:00:00.000Z", currentIndex: 0, completed: false, tags: [], pairs: [pair("we-1", "Easy one.", "Câu dễ.")] },
  ]);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  // First visit: defaults — all lessons, saved order, empty search.
  await expect(page.getByTestId("lesson-Zulu done hard")).toBeVisible();
  await expect(page.getByLabel("Tìm bài")).toHaveValue("");
  await expect(page.getByLabel("Sắp xếp bài")).toHaveValue("saved");

  await page.getByRole("radio", { name: "Đang học dở" }).click();
  await page.getByRole("button", { name: /Có câu khó/ }).click();
  await page.getByLabel("Sắp xếp bài").selectOption("title");
  await page.getByLabel("Tìm bài").fill("Alpha");
  await expect(page.getByTestId("lesson-Alpha wip hard")).toBeVisible();
  await expect(page.getByTestId("lesson-Mid wip easy")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("kwankii.library.v1"))).toContain('"sourceFilter":"in-progress"');

  // Re-entering (reload) restores every remembered choice untouched.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Tìm bài")).toHaveValue("Alpha");
  await expect(page.getByLabel("Sắp xếp bài")).toHaveValue("title");
  await expect(page.getByRole("radio", { name: "Đang học dở" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: /Có câu khó/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("lesson-Alpha wip hard")).toBeVisible();
  await expect(page.getByTestId("lesson-Zulu done hard")).toHaveCount(0);
  await expect(page.getByTestId("lesson-Mid wip easy")).toHaveCount(0);

  // The completedOnly toggle persists the same way (switch source back to all
  // first — in-progress and completed-only are mutually exclusive by design).
  await page.getByLabel("Tìm bài").fill("");
  await page.getByRole("radio", { name: "Mọi nguồn" }).click();
  await page.getByRole("button", { name: /Đã hoàn thành/ }).click();
  await expect(page.getByTestId("lesson-Zulu done hard")).toBeVisible();
  await expect(page.getByTestId("lesson-Alpha wip hard")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("kwankii.library.v1"))).toContain('"completedOnly":true');
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /Đã hoàn thành/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("lesson-Zulu done hard")).toBeVisible();
});

// ADR 0086: when a filter (possibly remembered from a previous visit, ADR
// 0083) hides lessons, Thư viện says so above the list with a "Xem tất cả"
// reset — otherwise a returning user thinks lessons are lost.
// Lý do: phiên PO khách ảo 65 tuổi — lọc "Đang học dở" hôm qua, hôm nay mở
// Thư viện tưởng mất bài vì không có lời nhắc nào. ADR 0089: phiên PO khách ảo 65 tuổi điểm 4 — nhắc chung chung không nói rõ đang lọc theo nút nào trong ba nút giống nhau, nên dòng nhắc phải liệt kê tên lọc đang bật.
test("library filter notice names the active filters with Show all reset (ADR 0086, 0088)", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  const pair = (id: string, en: string, vi: string, difficult = false) => ({ id, english: en, vietnamese: vi, difficult });
  await page.addInitScript((lessons) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
    // Simulate yesterday's remembered filter arriving with the visit
    // (seeded once per tab session, so the reload below does not revive it
    // after "Xem tất cả" cleared the prefs key).
    if (!sessionStorage.getItem("seeded-0086")) {
      sessionStorage.setItem("seeded-0086", "1");
      localStorage.setItem("kwankii.library.v1", JSON.stringify({ query: "", sourceFilter: "in-progress", completedOnly: false, difficultOnly: false, sortKey: "saved" }));
    }
  }, [
    { id: "wip", title: "Alpha wip", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 1, completed: false, tags: [], pairs: [pair("w1", "One.", "Một.", true), pair("w2", "Two.", "Hai.")] },
    { id: "fresh", title: "Beta fresh", createdAt: "2026-12-02T00:00:00.000Z", currentIndex: 0, completed: false, tags: [], pairs: [pair("f1", "Three.", "Ba.")] },
    { id: "done", title: "Gamma done", createdAt: "2026-12-03T00:00:00.000Z", currentIndex: 0, completed: true, tags: [], pairs: [pair("g1", "Four.", "Bốn.")] },
  ]);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  // Remembered filter applied: Beta hidden, notice + reset button visible.
  await expect(page.getByTestId("lesson-Alpha wip")).toBeVisible();
  await expect(page.getByTestId("lesson-Beta fresh")).toHaveCount(0);
  await expect(page.getByTestId("library-filter-notice")).toContainText("Đang chỉ hiện: đang học dở");
  await expect(page.getByTestId("library-filter-notice")).toContainText("Xem tất cả");

  // ADR 0089: turning on a second filter names both, comma-joined, so the
  // user sees exactly which look-alike pills are hiding lessons — not just
  // the generic ADR 0086 wording. (ADR 0110: an OFF pill with facet count 0
  // is hidden, so this uses the difficult pill, whose count is > 0 here;
  // the completed pill is facet-0 under "Đang học dở" by construction.)
  await page.getByRole("button", { name: /Có câu khó/ }).click();
  await expect(page.getByTestId("library-filter-notice")).toContainText("Đang chỉ hiện: đang học dở, có câu khó");
  // Back to all sources with difficult off, the completed pill appears
  // (Gamma done; while difficult stayed on its facet count was 0 — ADR 0110).
  await page.getByRole("radio", { name: "Mọi nguồn" }).click();
  await page.getByRole("button", { name: /Có câu khó/ }).click();
  await page.getByRole("button", { name: /Đã hoàn thành/ }).click();
  await expect(page.getByTestId("library-filter-notice")).toContainText("Đang chỉ hiện: đã hoàn thành");

  // One tap resets everything: all lessons back, notice gone, prefs dropped.
  await page.getByTestId("library-filter-notice").getByRole("button", { name: "Xem tất cả" }).click();
  await expect(page.getByTestId("lesson-Beta fresh")).toBeVisible();
  await expect(page.getByTestId("library-filter-notice")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("kwankii.library.v1"))).toBeNull();

  // Reload: still unfiltered (the remembered prefs were cleared, not revived).
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("lesson-Beta fresh")).toBeVisible();
  await expect(page.getByTestId("library-filter-notice")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Mọi nguồn" })).toHaveAttribute("aria-checked", "true");
});

// ADR 0159 (audit L2/L3): on a 390px phone the filter-chip row scrolls
// sideways inside its frame (fade hint at the right edge, page itself
// never overflows), chip counts stay relative to the whole library while
// a no-match search runs, and the subtitle separates the filtered result
// count from the library total.
test("mobile filter row wraps (R5 sort full-width) and chip counts keep the library total while searching", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubBrowser(page, { translator: false });
  await seedTwoLessons(page);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("count-source-all")).toHaveText("3 bài");

  // L2/R5: the row wraps with the sort full-width below the pills; the page does not overflow.
  const row = page.locator(".lib-filter-row");
  await expect(row).toBeVisible();
  const overflow = await row.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  expect(overflow.pageOverflow).toBeLessThanOrEqual(0);

  // L3: a no-match search must not collapse the chip count to "Tất cả 0 bài".
  await page.getByLabel("Tìm bài").fill("không tồn tại xyz");
  await page.waitForTimeout(400);
  await expect(page.getByTestId("count-source-all")).toHaveText("3 bài");
  await expect(page.getByTestId("library-count-summary")).toHaveText("Đang hiện 0 trong tổng 3 bài");

  // Clearing the search restores the plain total subtitle. At zero results the
  // filter notice is gone and the empty card's Xóa bộ lọc is the single exit.
  await expect(page.getByTestId("library-filter-notice")).toHaveCount(0);
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(page.getByTestId("library-count-summary")).toContainText("3 bài học");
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
  await page.locator("article.card").first().getByRole("button", { name: "Phát", exact: true }).click();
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
  await expect(page.getByText("Không tìm thấy bài học phù hợp.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Xóa bộ lọc" })).toBeVisible();
});

test("a tag added on the card is searchable and removable", async ({ page }) => {
  await stubBrowser(page);
  await seedTwoLessons(page);
  await page.goto("/my-lessons");

  const card = page.getByTestId("lesson-Du lịch");
  await expect(card.getByRole("button", { name: "+ Nhãn" })).toHaveCount(0);
  await openLessonMenu(card);
  await card.getByTestId("lesson-menu-add-tag").click();
  await card.getByLabel("Nhãn mới").fill("đi tàu");
  await card.getByLabel("Nhãn mới").press("Enter");
  await expect(card.getByText("đi tàu")).toBeVisible();

  await page.getByLabel("Tìm bài").fill("di tau");
  await expect(page.getByTestId("lesson-Du lịch")).toBeVisible();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toHaveCount(0);

  await page.getByLabel("Tìm bài").fill("");
  await page.getByTestId("lesson-Du lịch").getByRole("button", { name: "Xóa nhãn đi tàu" }).click();
  await expect(page.getByTestId("lesson-Du lịch").getByText("đi tàu")).toHaveCount(0);
});

test("vault chips filter the library by language pair when vaults are on", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [
        {
          id: "coffee", title: "Cà phê sáng", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: true,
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

  await expect(page.getByRole("radio", { name: "Việt–Anh" })).toBeVisible();
  // Vault pills now carry a lesson count with unit (ADR 0068), same facet
  // counting as the source/status pills: the all-vault pill counts every
  // lesson, each pair pill counts only its own pair.
  await expect(page.getByTestId("count-vault-all")).toHaveText("3 bài");
  await expect(page.getByTestId("count-vault-en|vi")).toHaveText("2 bài");
  await expect(page.getByTestId("count-vault-ja|vi")).toHaveText("1 bài");
  await page.getByRole("radio", { name: "Việt–Nhật" }).click();
  await expect(page.getByTestId("lesson-Du lịch")).toBeVisible();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toHaveCount(0);
  // Facet rule: vault counts obey the OTHER active filters (ADR 0054/0068) —
  // turning on "Đã hoàn thành" (only the en lesson is completed) drops the
  // ja vault count to 0 even though the vault selection itself is unchanged.
  // (ADR 0110: the pill stays visible here because its facet count is 1.)
  await page.getByRole("radio", { name: "Tất cả" }).click();
  await page.getByRole("button", { name: /Đã hoàn thành/ }).click();
  await expect(page.getByTestId("count-vault-all")).toHaveText("1 bài");
  await expect(page.getByTestId("count-vault-ja|vi")).toBeHidden();
  await page.getByRole("button", { name: /Đã hoàn thành/ }).click();
  await expect(page.getByTestId("count-vault-ja|vi")).toHaveText("1 bài");

  await page.getByRole("radio", { name: "Tất cả" }).click();
  await expect(page.getByTestId("lesson-Cà phê sáng")).toBeVisible();
});

test("the assistant turns vaults on and the selector appears in the library", async ({ page }) => {
  await stubBrowser(page);
  await seedTwoLessons(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await page.getByRole("button", { name: "Việc khác" }).click();
  await page.getByRole("button", { name: "Ngăn bài theo ngôn ngữ" }).click();
  await expect(page.getByTestId("vault-card")).toBeVisible();
  await page.getByTestId("vault-card").getByRole("button", { name: "Bật Ngăn bài" }).click();
  await expect(page.getByTestId("vault-card")).toContainText("Đã bật Ngăn bài");
  await page.getByTestId("vault-card").getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Đóng trợ lý" }).click();

  await gotoTab(page, "Thư viện");
  await expect(page.getByRole("radio", { name: "Tất cả" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Việt–Anh" })).toBeVisible();
});

test("adding a lesson into a new Japanese vault stores its language pair", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => localStorage.setItem("kwankii.vaults.v1", JSON.stringify({ enabled: true })));
  await page.goto("/");
  await gotoTab(page, "Nhập");
  await openImportAdvanced(page);

  await page.getByRole("button", { name: "Ngăn mới…" }).click();
  await page.getByLabel("Ngôn ngữ luyện").selectOption({ label: "Nhật" });
  await page.getByLabel("Ngôn ngữ nghĩa").selectOption({ label: "Việt" });
  await page.getByRole("button", { name: "Dùng Ngăn này" }).click();
  await expect(page.getByRole("radio", { name: "Việt–Nhật" })).toHaveAttribute("aria-checked", "true");

  await page.getByLabel("Câu cần học").fill("こんにちは。 | Xin chào.\nありがとうございます。 | Cảm ơn bạn rất nhiều.");
  await page.getByTestId("import-parse-btn").click();
  await expect(page.getByRole("button", { name: "Lưu thành bài học (2 câu)" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu thành bài học (2 câu)" }).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();

  await expect.poll(async () => {
    const lessons = ((await readLessonStore(page)).lessons ?? []) as unknown as { langPair?: { practice: string }; pairs?: { english: string }[] }[];
    return lessons.find((lesson) => lesson.langPair?.practice === "ja")?.pairs?.[0]?.english;
  }).toContain("こんにちは");
  const savedStore = await readLessonStore(page) as { lessons: { langPair?: { practice: string; meaning: string }; pairs: { english: string }[] }[] };
  const saved = (savedStore.lessons ?? []).find((lesson) => lesson.langPair?.practice === "ja");
  expect(saved?.langPair).toEqual({ practice: "ja", meaning: "vi" });
  expect(saved?.pairs[0].english).toContain("こんにちは");
});

test("library card menu is grouped, export is one entry, tags stay on the card, and no overlap at 390px", async ({ page }) => {
  await stubBrowser(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings");
  await createLesson(page, "Grouped", "One. | Một.\nTwo. | Hai.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  const card = page.getByTestId("lesson-Grouped");
  await expect(card.getByRole("button", { name: "+ Nhãn" })).toHaveCount(0);
  await openLessonMenu(card);
  await expect(card.getByTestId("lesson-menu-add-tag")).toBeVisible();
  const menu = card.getByTestId("lesson-menu");
  await expect(menu).toBeVisible();
  for (const heading of ["Học & Nghe", "Sửa & Tổ chức", "Chia sẻ", "Nguy hiểm"]) await expect(menu.getByText(heading, { exact: true })).toBeVisible();
  // untagged cards hide the empty on-card + Nhãn button; the overflow entry above is the tag entry (tagged cards keep the on-card button)
  await expect(menu.getByRole("button", { name: "Quản lý nhãn" })).toHaveCount(0);
  // export collapsed to one entry; formats appear only after opening it
  await expect(menu.getByRole("button", { name: "Xuất bài…" })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Xuất bài \(JSON\)/ })).toHaveCount(0);
  // ADR 0121: menu height capped in the viewport, body scrolls internally, and the
  // pinned danger footer (Xóa bài) is inside the viewport at open. Measured before
  // the export click below: Playwright scrolls the page to reach that button,
  // which would move the footer back below the fold (PR #183 CI: 943px).
  const viewport = page.viewportSize()!;
  const menuBoxAtOpen = await menu.boundingBox();
  expect(menuBoxAtOpen!.height).toBeLessThanOrEqual(viewport.height);
  const dangerBox = await menu.getByRole("button", { name: "Xóa bài" }).boundingBox();
  expect(dangerBox).not.toBeNull();
  expect(dangerBox!.y).toBeGreaterThanOrEqual(0);
  expect(dangerBox!.y + dangerBox!.height).toBeLessThanOrEqual(viewport.height);
  expect(dangerBox!.height).toBeGreaterThanOrEqual(44);
  const scrollStyle = await card.getByTestId("lesson-menu-scroll").evaluate((el) => getComputedStyle(el).overflowY);
  expect(scrollStyle).toBe("auto");
  await menu.getByRole("button", { name: "Xuất bài…" }).click();
  await expect(menu.getByRole("button", { name: /Xuất bài \(JSON\)/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Xuất bài kèm ghi âm \(ZIP\)/ })).toBeVisible();
  // danger group is separated and last, with a clear gap above it and danger-coloured text
  const items = await menu.locator(".lib-menu-item:visible").allTextContents();
  expect(items.at(-1)).toContain("Xóa bài");
  const dangerStyle = await menu.locator(".lib-menu-danger").evaluate((el) => ({ marginTop: parseFloat(getComputedStyle(el).marginTop), paddingTop: parseFloat(getComputedStyle(el).paddingTop) }));
  expect(dangerStyle.marginTop + dangerStyle.paddingTop).toBeGreaterThanOrEqual(24);
  const dangerColor = await menu.getByRole("button", { name: "Xóa bài" }).evaluate((el) => getComputedStyle(el).color);
  const normalColor = await menu.getByRole("button", { name: "Nhân bản bài" }).evaluate((el) => getComputedStyle(el).color);
  expect(dangerColor).not.toEqual(normalColor);
  // ADR 0115: menu is one full-width column inside the card (no staggered 2-col wrap),
  // and the floating assistant FAB is hidden while it is open
  const groupBoxes = await menu.locator(".lib-menu-group").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
  expect(Math.max(...groupBoxes) - Math.min(...groupBoxes)).toBeLessThanOrEqual(1);
  const itemWidths = await menu.locator(".lib-menu-item:visible").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  // export-format items sit inside the padded export sheet, so allow its padding/border inset
  expect(Math.max(...itemWidths) - Math.min(...itemWidths)).toBeLessThanOrEqual(12);
  await expect(page.locator(".guide-fab")).toBeHidden();
  // menu stays in-flow inside the card (page scrolls to reach the danger group; it never overlays the tabbar)
  const navBox = await page.getByRole("navigation", { name: "Điều hướng chính" }).boundingBox();
  const menuBox = await menu.boundingBox();
  expect(menuBox!.y).toBeLessThan(navBox!.y);
  // deleting a lesson asks in a large readable in-app confirmation naming the lesson and the consequence
  await menu.getByRole("button", { name: "Xóa bài" }).click();
  const confirm = card.getByTestId("delete-confirm");
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("Grouped");
  await expect(confirm).toContainText("tiến độ của bài này sẽ bị xoá");
  await expect(confirm).toContainText("không hoàn tác được");
  const cancelBox = await confirm.getByRole("button", { name: "Không xoá" }).boundingBox();
  expect(cancelBox!.height).toBeGreaterThanOrEqual(48);
  // ADR 0115: filled danger confirm label must be visible — text colour != fill colour
  const yesStyle = await confirm.getByRole("button", { name: "Xóa bài" }).evaluate((el) => {
    const s = getComputedStyle(el);
    return { color: s.color, backgroundColor: s.backgroundColor };
  });
  expect(yesStyle.color).not.toEqual(yesStyle.backgroundColor);
  await expect(confirm.getByRole("button", { name: "Xóa bài" })).toBeVisible();
  await confirm.getByRole("button", { name: "Không xoá" }).click();
  await expect(card.getByTestId("delete-confirm")).toHaveCount(0);
  await expect(card).toBeVisible();
});

test("share lesson link copies the URL and shows a toast without closing the menu", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [{
        id: "share-test", title: "Share test", createdAt: new Date().toISOString(), currentIndex: 0, completed: false,
        pairs: [{ id: "share-pair", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }],
      }],
    }));
  });
  await page.goto("/my-lessons");
  const card = page.getByTestId("lesson-Share test");
  await openLessonMenu(card);
  const copyButton = card.getByTestId("share-link-copy");
  await expect(copyButton).toBeVisible();
  await copyButton.click();

  await expect(page.getByTestId("app-toast")).toHaveText(/Đã sao chép liên kết bài/);
  await expect(card.getByTestId("lesson-menu")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/^https?:\/\/[^/]+\/share#lesson=/);
  const payload = copied.split("#lesson=")[1];
  const decoded = JSON.parse(new TextDecoder().decode(pako.inflate(Uint8Array.from(atob(payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "=")), (char) => char.charCodeAt(0)))));
  expect(decoded).toMatchObject({ id: "share-test", title: "Share test" });
  expect(decoded.pairs[0]).toMatchObject({ english: "Hello there.", vietnamese: "Xin chào." });
});

// ADR 0101 (PO S09 point 1): opening delete on a lesson far down the list must
// scroll the inline confirmation into view and focus the safe cancel button —
// otherwise the user sees nothing change and thinks the tap missed.
test("delete confirmation on the last lesson scrolls into view and focuses cancel (ADR 0101)", async ({ page }) => {
  await stubBrowser(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(700); // let the first-run sample seed persist before replacing the store
  const lessons = Array.from({ length: 15 }, (_, i) => ({
    id: `far-${i}`,
    title: i === 14 ? "FarLast" : `Bulk ${String(i).padStart(2, "0")}`,
    pairs: [{ id: `far-${i}-p1`, english: `Sentence number ${i}.`, vietnamese: `Câu ${i}.`, difficult: false }],
    tags: [],
    completed: false,
    currentIndex: 0,
    createdAt: new Date(2026, 0, i + 1).toISOString(),
    sample: false,
  }));
  await putLessonStore(page, { version: 1, lessons });
  await page.reload();
  await gotoTab(page, "Thư viện");
  const card = page.getByTestId("lesson-FarLast");
  await expect(card).toBeVisible();
  await openLessonMenu(card);
  await card.getByTestId("lesson-menu").getByRole("button", { name: "Xóa bài" }).click();
  const confirm = card.getByTestId("delete-confirm");
  await expect(confirm).toBeVisible();
  // the box must actually be inside the viewport (scrolled there), not just in the DOM
  await expect.poll(async () => {
    const box = await confirm.boundingBox();
    const viewport = page.viewportSize()!;
    return Boolean(box && box.y >= -1 && box.y + box.height <= viewport.height + 1);
  }).toBe(true);
  // default focus is the safe cancel button, not the danger confirm button
  await expect(confirm.getByRole("button", { name: "Không xoá" })).toBeFocused();
});

test("library renders capped batches over full-store filters, with cheap completed/difficult pills", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/");
  await page.waitForTimeout(700); // let the first-run sample seed persist before replacing the store
  const lessons = Array.from({ length: 65 }, (_, i) => ({
    id: `bulk-${i}`,
    title: `Bulk ${String(i).padStart(2, "0")}`,
    pairs: [{ id: `bulk-${i}-p1`, english: `Sentence number ${i}.`, vietnamese: `Câu ${i}.`, difficult: i < 40 }],
    tags: [],
    completed: i < 5,
    currentIndex: 0,
    createdAt: new Date(2026, 0, i + 1).toISOString(),
    sample: false,
  }));
  await putLessonStore(page, { version: 1, lessons });
  await page.reload();
  await gotoTab(page, "Thư viện");
  await expect(page.locator(".lib-subtitle")).toContainText(/6[56] bài học/);
  const cards = page.locator(".lib-list .lib-card");
  await expect(cards).toHaveCount(30);
  const domBefore = await page.evaluate(() => document.querySelectorAll("*").length);
  console.log(`LIBRARY_DOM_BEFORE=${domBefore}`);
  expect(domBefore, `library DOM nodes before Xem thêm: ${domBefore}`).toBeLessThanOrEqual(1400);
  await expect(page.getByTestId("difficult-show-more")).toBeVisible();
  expect(await page.getByTestId("library-show-more").evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48);

  await page.getByRole("button", { name: "Xem thêm" }).first().click();
  await expect(cards).toHaveCount(60);
  console.log(`LIBRARY_DOM_AFTER_60=${await page.evaluate(() => document.querySelectorAll("*").length)}`);

  // Pill counts carry their unit (ADR 0065 for the toggle pills, ADR 0066
  // extending the same unit to the source row): a bare number reads as
  // either sentences or lessons, so "Đã hoàn thành" shows "… bài" and the
  // source pills (Tất cả / Ghi âm / Đang học dở) show "… bài" too. The
  // "Có câu khó" pill counts LESSONS with >=1 difficult sentence (what the
  // filter returns), so it shows "… bài" (ADR 0079) — the "… câu" unit
  // stays only on the Câu khó heading below, which counts real sentences.
  await expect(page.getByTestId("count-completed")).toHaveText("5 bài");
  await expect(page.getByTestId("count-difficult")).toHaveText("40 bài");
  await expect(page.getByText("Câu khó · 40 câu")).toBeVisible();
  await expect(page.getByTestId("count-source-all")).toHaveText(/6[56] bài/);
  // Empty source pills are hidden (not shown as "0 bài"); they reappear at count > 0.
  await expect(page.getByTestId("count-source-recording")).toBeHidden();
  await expect(page.getByTestId("count-source-in-progress")).toBeHidden();
  await page.getByRole("button", { name: "Đã hoàn thành" }).click();
  await expect(cards).toHaveCount(5);
  // Facet counts exclude their own pill: completed stays 5 while on, difficult narrows to the 5 completed lessons that have difficult pairs (i<5 ⊂ i<40) — still in lessons (ADR 0079).
  await expect(page.getByTestId("count-completed")).toHaveText("5 bài");
  await expect(page.getByTestId("count-difficult")).toHaveText("5 bài");
  await page.getByRole("button", { name: "Đã hoàn thành" }).click();
  await page.getByRole("button", { name: "Có câu khó" }).click();
  await expect(cards).toHaveCount(30);
  await page.getByTestId("library-show-more").click();
  await expect(cards).toHaveCount(40);
});

test("library card tap plays the lesson, rename lives behind the menu (ADR 0050)", async ({ page }) => {
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "TapPlay", "One. | Một.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  const card = page.getByTestId("lesson-TapPlay");
  await expect(card).toBeVisible();
  // the title is a static play target, not an always-editable input
  await expect(card.getByLabel("Tên bài", { exact: true })).toHaveCount(0);
  // rename via the ⋯ menu swaps in the title input
  await openLessonMenu(card);
  await expect(card.getByTestId("lesson-menu")).toBeVisible();
  await card.getByRole("button", { name: "Sửa tên bài" }).click();
  const titleInput = card.getByLabel("Tên bài", { exact: true });
  await expect(titleInput).toHaveValue("TapPlay");
  await titleInput.fill("TapPlay Renamed");
  // the card testid tracks the title, so re-locate on the page after filling
  await page.getByLabel("Tên bài", { exact: true }).press("Enter");
  await expect(page.getByTestId("lesson-TapPlay Renamed")).toBeVisible();
  await expect(page.getByTestId("lesson-TapPlay Renamed").getByLabel("Tên bài", { exact: true })).toHaveCount(0);
  // tapping the card body (meta line) plays immediately, like the ▶ button
  await page.getByTestId("lesson-TapPlay Renamed").getByText(/câu/).first().click();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
  await expect(sheet(page)).toHaveCount(0);
  // tapping the title does the same
  await page.getByTestId("lesson-TapPlay Renamed").getByRole("button", { name: "TapPlay Renamed" }).click();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole("button", { name: "Thoát" }).click();
});

// ADR 0082: a lesson whose every sentence has a prefetched voice clip shows a plain
// "Đã tải" badge on the card itself (not hidden in the ⋯ menu); a lesson with a missing
// clip does not. The clip cache is seeded directly in its IndexedDB store, the same
// place prefetch writes (key aura-1|<speaker>|<lang>|<sentence>).
test("library card shows the Downloaded badge only when every sentence is stored offline (ADR 0082)", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [
        { id: "stored-lesson", title: "Stored offline", createdAt: "2026-12-01T00:00:00.000Z", pairs: [{ id: "p1", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }], currentIndex: 0, completed: false },
        { id: "partial-lesson", title: "Partly stored", createdAt: "2026-12-01T00:00:00.000Z", pairs: [{ id: "p2", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }, { id: "p3", english: "Goodbye now.", vietnamese: "Tạm biệt.", difficult: false }], currentIndex: 0, completed: false },
      ],
    }));
  });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("lesson-Stored offline")).toBeVisible();
  await expect(page.getByTestId("lesson-Stored offline").getByTestId("downloaded-badge")).toHaveCount(0);
  // Imported offline clip uses the cache-key schema model|speaker|language|sentence.
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("kwankii-voice", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("clips", { keyPath: "key" });
      req.onsuccess = () => {
        const store = req.result.transaction("clips", "readwrite").objectStore("clips");
        const keys = ["aura-1|luna|en|Hello there.", "aura-1|luna|vi|Xin chào."];
        let left = keys.length;
        for (const key of keys) {
          const put = store.put({ key, blob: new Blob(["MP3"], { type: "audio/mpeg" }), size: 3, lastUsed: Date.now() });
          put.onsuccess = () => { if (--left === 0) resolve(); };
          put.onerror = () => reject(put.error);
        }
      };
      req.onerror = () => reject(req.error);
    });
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  const storedCard = page.getByTestId("lesson-Stored offline");
  await expect(storedCard.getByTestId("downloaded-badge")).toHaveCount(0);
  const indicator = storedCard.getByTestId("card-download-btn");
  await expect(page.getByTestId("lesson-Stored offline").getByTestId("card-download-btn")).toHaveAttribute("aria-label", "Đã tải · nghe được không cần mạng", { timeout: 10_000 });
  await expect(indicator).toBeDisabled();
  await expect(indicator).toHaveText("");
  const indBox = await indicator.boundingBox();
  expect(indBox?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(indBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(page.getByTestId("lesson-Partly stored").getByTestId("downloaded-badge")).toHaveCount(0);
  await expect(page.getByTestId("lesson-Partly stored").getByTestId("card-download-btn")).toHaveCount(0);
});

// ADR 0085: the "Đã tải" pill filters the library to badge-carrying lessons only
// (same allTextsStored condition as the ADR 0081 badge), carries a facet count
// like its neighbours, and persists in kwankii.library.v1 like the other
// extra filters (ADR 0083).
test("library Downloaded pill filters to fully-stored lessons only and persists (ADR 0085)", async ({ page }) => {
  await stubBrowser(page);
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [
        { id: "stored-lesson", title: "Stored offline", createdAt: "2026-12-01T00:00:00.000Z", pairs: [{ id: "p1", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }], currentIndex: 0, completed: false },
        { id: "partial-lesson", title: "Partly stored", createdAt: "2026-12-01T00:00:00.000Z", pairs: [{ id: "p2", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }, { id: "p3", english: "Goodbye now.", vietnamese: "Tạm biệt.", difficult: false }], currentIndex: 0, completed: false },
      ],
    }));
  });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  // Imported offline clip uses the cache-key schema model|speaker|language|sentence.
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("kwankii-voice", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("clips", { keyPath: "key" });
      req.onsuccess = () => {
        const store = req.result.transaction("clips", "readwrite").objectStore("clips");
        const keys = ["aura-1|luna|en|Hello there.", "aura-1|luna|vi|Xin chào."];
        let left = keys.length;
        for (const key of keys) {
          const put = store.put({ key, blob: new Blob(["MP3"], { type: "audio/mpeg" }), size: 3, lastUsed: Date.now() });
          put.onsuccess = () => { if (--left === 0) resolve(); };
          put.onerror = () => reject(put.error);
        }
      };
      req.onerror = () => reject(req.error);
    });
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  const pill = page.getByRole("button", { name: /^Đã tải\d/ });
  await expect(pill).toBeVisible();
  await expect(page.getByTestId("count-downloaded")).toContainText("1 bài");
  await expect(page.getByTestId("lesson-Partly stored")).toBeVisible();
  await pill.click();
  await expect(page.getByTestId("lesson-Stored offline")).toBeVisible();
  await expect(page.getByTestId("lesson-Partly stored")).toHaveCount(0);
  await expect(pill).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("kwankii.library.v1"))).toContain('"downloadedOnly":true');
  // persisted across a visit (ADR 0083 prefs), still filtering
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /^Đã tải\d/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("lesson-Partly stored")).toHaveCount(0);
  // toggling off shows everything again and unpersists
  await page.getByRole("button", { name: /^Đã tải\d/ }).click();
  await expect(page.getByTestId("lesson-Partly stored")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("kwankii.library.v1"))).toContain('"downloadedOnly":false');
});

// ADR 0088: offline download starts from a button on the card face (not only the
// ⋯ menu): it shows done/total while downloading, then flips to the disabled
// "Đã tải" state that matches the ADR 0082 badge. Reason: users from
// YouTube/Spotify look for the download control on the row itself; a badge that
// only reports state cannot start a download. The worker is routed here with a
// delay so the in-progress label is observable before completion.
test("library card face download button starts the download, shows progress, then the downloaded state (ADR 0088)", async ({ page }) => {
  await stubBrowser(page);
  await page.route("https://voice.test/**", async (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (route.request().url().endsWith("/health")) return route.fulfill({ status: 200, headers: cors, body: "{}" });
    await new Promise((resolve) => setTimeout(resolve, 900));
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "audio/mpeg" }, body: "MP3-BYTES" });
  });
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [
        { id: "face-lesson", title: "Face download", createdAt: "2026-12-01T00:00:00.000Z", pairs: [{ id: "p1", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }, { id: "p2", english: "Goodbye now.", vietnamese: "Tạm biệt.", difficult: false }], currentIndex: 0, completed: false },
      ],
    }));
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: true, url: "https://voice.test", key: "secret-key", storeClips: true }));
  });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  const card = page.getByTestId("lesson-Face download");
  await expect(card).toBeVisible();
  const btn = card.getByTestId("card-download-btn");
  await expect(btn).toBeVisible();
  await expect(btn).toContainText("Tải xuống");
  await expect(btn).toBeEnabled();
  // touch target meets the 48px token floor
  const box = await btn.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  await expect(card.getByTestId("downloaded-badge")).toHaveCount(0);
  // no ⋯ menu is opened: the face button alone starts the download
  await btn.click();
  await expect(btn).toBeDisabled();
  await expect.poll(async () => (await btn.innerText())).toMatch(/Đang tải giọng/);
  await expect(card.getByTestId("lesson-menu")).toHaveCount(0);
  // completion flips the face button to the downloaded state matching the badge
  await expect(btn).toHaveAttribute("aria-label", "Đã tải · nghe được không cần mạng", { timeout: 15_000 });
  await expect(btn).toBeDisabled();
  await expect(btn).toHaveText("");
  const doneBox = await btn.boundingBox();
  expect(doneBox?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(doneBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(card.getByTestId("downloaded-badge")).toHaveCount(0);
  // the menu entry mirrors the face button (ADR 0090): same "Đã tải" state, disabled —
  // no second name for the same job, and no pointless re-download once stored
  await card.getByRole("button", { name: "Tùy chọn khác" }).click();
  await expect(card.getByTestId("lesson-menu-download")).toContainText("Đã tải");
  await expect(card.getByTestId("lesson-menu-download")).toBeDisabled();
});

test("downloaded library card keeps its title readable at 360px (no squeeze regression)", async ({ page }) => {
  await stubBrowser(page);
  await page.setViewportSize({ width: 360, height: 740 });
  const longTitle = "A rather long lesson title that must stay visible";
  await page.addInitScript((title) => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [
        { id: "stored-360", title, createdAt: "2026-12-01T00:00:00.000Z", pairs: [{ id: "p1", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }], currentIndex: 0, completed: false },
      ],
    }));
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: true, url: "https://voice.test", key: "secret-key", storeClips: true }));
  }, longTitle);
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  // Imported offline clip uses the cache-key schema model|speaker|language|sentence.
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("kwankii-voice", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("clips", { keyPath: "key" });
      req.onsuccess = () => {
        const store = req.result.transaction("clips", "readwrite").objectStore("clips");
        const keys = ["aura-1|luna|en|Hello there.", "aura-1|luna|vi|Xin chào."];
        let left = keys.length;
        for (const key of keys) {
          const put = store.put({ key, blob: new Blob(["MP3"], { type: "audio/mpeg" }), size: 3, lastUsed: Date.now() });
          put.onsuccess = () => { if (--left === 0) resolve(); };
          put.onerror = () => reject(put.error);
        }
      };
      req.onerror = () => reject(req.error);
    });
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  const card = page.getByTestId(`lesson-${longTitle}`);
  await expect(card).toBeVisible();
  await expect(card.getByTestId("downloaded-badge")).toHaveCount(0);
  await expect(card.getByTestId("card-download-btn")).toHaveAttribute("aria-label", "Đã tải · nghe được không cần mạng", { timeout: 10_000 });
  await expect(card.getByTestId("card-download-btn")).toHaveText("");
  const title = card.locator(".lib-title-btn");
  await expect(title).toContainText(longTitle);
  const titleBox = await title.boundingBox();
  expect(titleBox?.width ?? 0).toBeGreaterThanOrEqual(100);
  expect(titleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  const cardBox = await card.boundingBox();
  expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);
  for (const btn of [card.getByTestId("card-download-btn"), card.locator(".lib-play"), card.locator(".lib-dots")]) {
    const box = await btn.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);
  }
  const overflow = await card.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// ADR 0100: the ended summary must lead straight back into practising the
// sentences just self-graded "Chưa ổn" in that run — not via the global
// difficult queue. With all-OK grades there is nothing to practise, so no button.
test("ended screen: practice-not-ok button appears only with not-OK grades and replays exactly those sentences (ADR 0100)", async ({ page }) => {
  // Three sequential runs = 8 grade cycles. Each cycle waits out a real
  // listen window (2000ms settle floor in listen-window.ts, unscaled by
  // pauseScale), so ~3.4s/pair is irreducible app time: 30s default timeout
  // cannot fit this test even locally (trace: grade clicks at 15.5/18.8/21.7s).
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await stubBrowser(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await setPauseScale(page, "0.1");
  await createLesson(page, "EndedNotOk", "Alpha one. | Một.\nBravo two. | Hai.\nCharlie three. | Ba.");
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  const card = page.getByTestId("lesson-EndedNotOk");
  await card.getByRole("button", { name: "Phát", exact: true }).click();
  const notOk = sheet(page).getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true });
  const ok = sheet(page).getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true });
  await expect(notOk).toBeVisible({ timeout: 15_000 });
  await notOk.click();
  await notOk.click();
  await ok.click();
  await expect(sheet(page).getByText("Xong bài!")).toBeVisible({ timeout: 15_000 });
  const practiceBtn = sheet(page).getByTestId("ended-practice-not-ok");
  await expect(practiceBtn).toHaveText("Luyện lại 2 câu chưa ổn");
  await page.evaluate(() => ((window as unknown as { __spoken: string[] }).__spoken.length = 0));
  await practiceBtn.click();
  // grade through the practice run (each reveal waits for a grade), then
  // only the two not-OK sentences have been spoken again, in run order
  await ok.click();
  await ok.click();
  await expect.poll(async () => (await spoken(page)).some((line) => line.includes("Bravo two."))).toBe(true);
  const replayed = (await spoken(page)).filter((line) => line.startsWith("en-US")).map((line) => line.slice(line.indexOf(":") + 1));
  const deduped = replayed.filter((line, i) => line !== replayed[i - 1]);
  expect(deduped).toEqual(["Alpha one.", "Bravo two."]);
  await sheet(page).getByRole("button", { name: "Thoát" }).click();

  // all-OK run: no not-OK sentences, so the button must not appear.
  // Exiting the practice run leaves the one-line mini-player docked over
  // the card's play button (ADR 0178: no close button; body tap reopens).
  // Invoke the card button directly — the mini overlays its click point.
  await expect(page.getByTestId("mini-player")).toBeVisible();
  await card.getByRole("button", { name: /Phát lại/ }).evaluate((el) => (el as HTMLButtonElement).click());
  await ok.click();
  await ok.click();
  await ok.click();
  await expect(sheet(page).getByText("Xong bài!")).toBeVisible({ timeout: 15_000 });
  await expect(sheet(page).getByTestId("ended-practice-not-ok")).toHaveCount(0);
});

// ADR 0110: an OFF toggle pill whose facet count is 0 is hidden (1 plain
// lesson: nothing completed, downloaded or difficult) — but the ON pill is
// never hidden, even at count 0, and the source radio group (incl. Tất cả)
// is never hidden.
test("empty off toggle pills hide, on pill and source radios stay (ADR 0110)", async ({ page }) => {
  await stubBrowser(page, { translator: false });
  await page.addInitScript(() => {
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({
      version: 1,
      lessons: [{ id: "only", title: "Only lesson", createdAt: "2026-12-01T00:00:00.000Z", currentIndex: 0, completed: false, tags: [], pairs: [{ id: "o1", english: "One.", vietnamese: "Một.", difficult: false }] }],
    }));
  });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("lesson-Only lesson")).toBeVisible();
  await expect(page.getByRole("button", { name: /Đã hoàn thành/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Đã tải/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Có câu khó/ })).toHaveCount(0);
  await expect(page.getByTestId("count-completed")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Mọi nguồn" })).toBeVisible();
  await expect(page.getByTestId("count-source-all")).toBeVisible();

  // Remembered ON difficult pill at facet count 0: stays visible and pressed.
  await page.evaluate(() => localStorage.setItem("kwankii.library.v1", JSON.stringify({ query: "", sourceFilter: "all", completedOnly: false, downloadedOnly: false, difficultOnly: true, sortKey: "saved" })));
  await page.reload();
  await page.waitForLoadState("networkidle");
  const difficult = page.getByRole("button", { name: /Có câu khó/ });
  await expect(difficult).toBeVisible();
  await expect(difficult).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("count-difficult")).toContainText("0 bài");
  // Turning it off hides it again (count still 0).
  await difficult.click();
  await expect(page.getByRole("button", { name: /Có câu khó/ })).toHaveCount(0);
  await expect(page.getByTestId("lesson-Only lesson")).toBeVisible();
});

test("edit sentence fields grow and tools are easy to tap on a small screen (ADR 0136)", async ({ page }) => {
  await stubBrowser(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const longEn = "Since 2012, when this generation first came of age, the world of work has changed beyond recognition entirely.";
  const longVi = "Từ năm 2012, khi thế hệ này lần đầu trưởng thành, thế giới việc làm đã thay đổi hoàn toàn không thể nhận ra.";
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill(`${longEn} | ${longVi}`);
  await page.getByTestId("import-parse-btn").click();
  await page.locator("#lesson-title").fill("Long edit");
  await page.getByLabel("Nghĩa tiếng Việt 1").fill(longVi);
  await save(page).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await gotoTab(page, "Thư viện");
  const card = page.getByTestId("lesson-Long edit");
  await openLessonMenu(card);
  await card.getByRole("button", { name: "Sửa câu", exact: true }).click();
  if (process.env.EDIT_SCREENSHOT_DIR) {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(process.env.EDIT_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: `${process.env.EDIT_SCREENSHOT_DIR}/after-390.png`, fullPage: true });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.screenshot({ path: `${process.env.EDIT_SCREENSHOT_DIR}/after-360.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  const en = card.getByLabel("Sửa câu Anh 1");
  await expect(en).toHaveValue(longEn);
  await expect(en).toHaveJSProperty("tagName", "TEXTAREA");
  const enBox = await en.boundingBox();
  expect(enBox).not.toBeNull();
  expect(enBox!.height).toBeGreaterThan(48);
  await expect(card.locator(".guide-fab")).toHaveCount(0);
  for (const name of ["Nghe câu 1", "Lên", "Xuống", "Xóa câu"]) {
    const btn = card.getByLabel(name).first();
    if (await btn.count()) {
      const box = await btn.boundingBox();
      expect(box, name).not.toBeNull();
      expect(Math.min(box!.width, box!.height), name).toBeGreaterThanOrEqual(48);
    }
  }
});

test("ADR 0138: import review (Nghe thử) plays the just-recorded blob slices, not TTS", async ({ page }) => {
  await stubBrowser(page);
  await stubRecording(page);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__clipLog = [] as { src: string; currentTime: number }[];
    class FakeAudio {
      onended: (() => void) | null = null; onerror: (() => void) | null = null; ontimeupdate: (() => void) | null = null; onloadedmetadata: (() => void) | null = null;
      playbackRate = 1; loop = false; currentTime = 0; readyState = 4;
      constructor(public src: string) {}
      play() {
        (w.__clipLog as unknown[]).push({ src: this.src, currentTime: this.currentTime });
        setTimeout(() => this.onended?.(), 10);
        return Promise.resolve();
      }
      pause() {}
    }
    w.Audio = FakeAudio;
  });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await openMoreWays(page);
  await page.getByRole("button", { name: "Ghi âm từ tab" }).click();
  await expect(page.getByTestId("live-text")).toContainText("Hello there. How are you today?");
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /^Dừng/ }).click();
  await expect(page.getByLabel("Câu cần học")).toHaveValue("Hello there.\nHow are you today?\nI am fine.");
  const clipLog = () => page.evaluate(() => ((window as unknown as { __clipLog: { src: string; currentTime: number }[] }).__clipLog ?? []).filter((e) => e.src.startsWith("blob:")));
  const spokenEn = () => page.evaluate(() => ((window as unknown as { __spoken: string[] }).__spoken ?? []).filter((line) => line.includes(":Hello there") || line.includes(":How are you") || line.includes(":I am fine")));

  // Parsing auto-plays the draft preview: it must come from the recorded blob slices.
  await page.getByTestId("import-parse-btn").click();
  await expect.poll(async () => (await clipLog()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  expect((await spokenEn()).length).toBe(0);

  // Per-sentence "Nghe thử" in the review list plays that sentence's slice too.
  // Wait for the autoplayed draft to settle first (its stop button disappears).
  await expect(page.getByRole("button", { name: "Dừng nghe thử" })).toBeHidden({ timeout: 8_000 }).catch(() => undefined);
  const before = (await clipLog()).length;
  // The sticky save bar can cover the row button; dispatch the click on the element.
  await page.locator(".pair-row").first().getByRole("button", { name: /Nghe thử/ }).evaluate((el) => (el as HTMLElement).click());
  await expect.poll(async () => (await clipLog()).length, { timeout: 10_000 }).toBeGreaterThan(before);
  expect((await spokenEn()).length).toBe(0);
});

test("audit C detail: delete dialog has dialog semantics + safe focus, menu fits 360px, sample is marked, search-empty has one exit", async ({ page }) => {
  await stubBrowser(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/my-lessons");
  await page.waitForLoadState("networkidle");
  // Sample badge + one-line guide (seeding logic untouched; only presentation).
  const sampleCard = page.getByTestId("lesson-Bài mẫu");
  await expect(sampleCard.getByTestId("sample-badge")).toContainText("dùng thử");
  await expect(sampleCard.getByTestId("sample-guide")).toBeVisible();
  // Menu fits viewport at 360px, danger visible in pinned footer without scroll.
  await sampleCard.getByRole("button", { name: "Tùy chọn khác" }).click();
  const menu = sampleCard.getByTestId("lesson-menu");
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox(); const vp = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
  expect(box!.y).toBeGreaterThanOrEqual(0); expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
  const danger = menu.getByRole("button", { name: "Xóa bài" });
  const dbox = await danger.boundingBox();
  expect(dbox!.y + dbox!.height).toBeLessThanOrEqual(vp.height);
  const normalColor = await menu.getByRole("button", { name: "Nhân bản bài" }).evaluate((el) => getComputedStyle(el).color);
  const itemColor = await menu.getByRole("button", { name: "Mở trình phát" }).evaluate((el) => getComputedStyle(el).color);
  expect(itemColor).toEqual(normalColor); // regular items use ink, not muted (checked via danger contrast below)
  expect(await danger.evaluate((el) => getComputedStyle(el).color)).not.toEqual(itemColor);
  // Dialog semantics + focus on safe button immediately on open.
  await danger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  const labelledBy = await dialog.getAttribute("aria-labelledby");
  expect(labelledBy).toBeTruthy();
  await expect(page.locator(`#${labelledBy}`)).toContainText("Xóa bài");
  await expect(dialog.getByRole("button", { name: "Không xoá" })).toBeFocused();
  await dialog.getByRole("button", { name: "Không xoá" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Search-empty: single Xóa bộ lọc exit, no duplicate notice button.
  await page.getByLabel("Tìm bài").fill("không tồn tại xyz");
  await expect(page.getByRole("button", { name: "Xóa bộ lọc" })).toBeVisible();
  await expect(page.getByTestId("library-filter-notice")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Xem tất cả" })).toHaveCount(0);
});

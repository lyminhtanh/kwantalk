import { expect, Page, test } from "@playwright/test";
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



type FakeFile = { id: string; name: string; mimeType: string; parents: string[]; content: Buffer; modifiedTime: string };

const files = new Map<string, FakeFile>();
let sequence = 0;
let oauthMode: "ok" | "cancel" = "ok";
let listFails = false;
let listDelayMs = 0;
let syncLists = 0;

function resetFake() {
  files.clear();
  sequence = 0;
  oauthMode = "ok";
  listFails = false;
  listDelayMs = 0;
  syncLists = 0;
}

function makeFile(name: string, mimeType: string, parents: string[], content: Buffer): FakeFile {
  const file: FakeFile = { id: `file-${++sequence}`, name, mimeType, parents, content, modifiedTime: new Date().toISOString() };
  files.set(file.id, file);
  return file;
}

const publicFile = (file: FakeFile) => ({ id: file.id, name: file.name, mimeType: file.mimeType, size: String(file.content.length), modifiedTime: file.modifiedTime });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

async function installFakeGoogle(page: Page) {
  await page.route("https://accounts.google.com/gsi/client", (route) => {
    const body = oauthMode === "cancel"
      ? "window.google = { accounts: { oauth2: { initTokenClient: (config) => ({ requestAccessToken: () => setTimeout(() => config.callback({ error: 'access_denied' }), 0) }) } } };"
      : "window.google = { accounts: { oauth2: { initTokenClient: (config) => ({ requestAccessToken: () => { window.__oauthCalls = (window.__oauthCalls || 0) + 1; setTimeout(() => config.callback({ access_token: 'fake-token', expires_in: 3600 }), 0); } }) } } };";
    return route.fulfill({ contentType: "application/javascript", body });
  });
  await page.route("https://openidconnect.googleapis.com/v1/userinfo", (route) => route.fulfill({ json: { email: "driver@example.com" } }));
  await page.route("https://www.googleapis.com/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname;
    try {
      if (path === "/drive/v3/files" && method === "GET") {
        const query = url.searchParams.get("q") ?? "";
        let result = [...files.values()];
        const parent = query.match(/'([^']+)' in parents/);
        const isSyncList = Boolean(parent && files.get(parent[1])?.name === "sync");
        if (isSyncList) {
          syncLists += 1;
          if (listDelayMs > 0) await sleep(listDelayMs);
          if (listFails) return route.fulfill({ status: 500, json: { error: "fake list failure" } });
        }
        if (parent) result = result.filter((file) => file.parents.includes(parent[1]));
        const name = query.match(/name = '([^']*)'/);
        if (name) result = result.filter((file) => file.name === name[1].replace(/\\'/g, "'"));
        if (query.includes("application/vnd.google-apps.folder")) result = result.filter((file) => file.mimeType === "application/vnd.google-apps.folder");
        return route.fulfill({ json: { files: result.map(publicFile) } });
      }
      if (path === "/drive/v3/files" && method === "POST") {
        const body = JSON.parse(request.postData() ?? "{}") as { name: string; mimeType?: string; parents?: string[] };
        return route.fulfill({ json: publicFile(makeFile(body.name, body.mimeType ?? "application/octet-stream", body.parents ?? [], Buffer.alloc(0))) });
      }
      const uploadMatch = path.match(/^\/upload\/drive\/v3\/files(?:\/([^/]+))?$/);
      if (uploadMatch && method === "POST") {
        const boundary = (request.headers()["content-type"] ?? "").split("boundary=")[1];
        const parts = (request.postDataBuffer() ?? Buffer.alloc(0)).toString("latin1").split(`--${boundary}`);
        const metadataPart = parts[1] ?? "";
        const metadataText = metadataPart.slice(metadataPart.indexOf("\r\n\r\n") + 4).replace(/\r\n$/, "");
        const metadata = JSON.parse(metadataText) as { name: string; mimeType?: string; parents?: string[] };
        const mediaPart = parts[2] ?? "";
        let media = mediaPart.slice(mediaPart.indexOf("\r\n\r\n") + 4);
        if (media.endsWith("\r\n")) media = media.slice(0, -2);
        return route.fulfill({ json: publicFile(makeFile(metadata.name, metadata.mimeType ?? "application/octet-stream", metadata.parents ?? [], Buffer.from(media, "latin1"))) });
      }
      if (uploadMatch && uploadMatch[1] && method === "PATCH") {
        const file = files.get(uploadMatch[1]);
        if (!file) return route.fulfill({ status: 404, json: {} });
        file.content = request.postDataBuffer() ?? Buffer.alloc(0);
        file.modifiedTime = new Date().toISOString();
        return route.fulfill({ json: publicFile(file) });
      }
      const fileMatch = path.match(/^\/drive\/v3\/files\/([^/]+)$/);
      if (fileMatch) {
        const file = files.get(decodeURIComponent(fileMatch[1]));
        if (!file) return route.fulfill({ status: 404, json: {} });
        if (method === "GET" && url.searchParams.get("alt") === "media") return route.fulfill({ body: file.content, contentType: file.mimeType || "application/octet-stream" });
        if (method === "GET") return route.fulfill({ json: publicFile(file) });
        if (method === "DELETE") {
          files.delete(file.id);
          return route.fulfill({ status: 204 });
        }
      }
      return route.fulfill({ status: 404, json: { error: `unhandled ${method} ${path}` } });
    } catch (error) {
      return route.fulfill({ status: 500, body: String(error) });
    }
  });
}

async function askAssistant(page: Page, question: string) {
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  await page.getByLabel("Câu hỏi cho trợ lý").fill(question);
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  return page.getByTestId("drive-card");
}

const CLOUD = "drive-cloud";

async function enableDrive(page: Page) {
  await page.goto("/");
  const card = await askAssistant(page, "đồng bộ google drive");
  await card.getByRole("button", { name: "Đăng nhập Google" }).click();
  await expect(card.getByText(/đồng bộ lần đầu xong/)).toBeVisible({ timeout: 15_000 });
  await page.goto("/");
  await expect(page.getByTestId(CLOUD)).toHaveAttribute("aria-label", /đã đồng bộ\. Bấm để đồng bộ ngay/, { timeout: 15_000 });
  await expect(page.getByTestId(CLOUD)).toContainText("Đã đồng bộ");
  await expect(page.getByTestId(CLOUD).locator(".sync-dot-clean")).toBeVisible();
  // ADR 0075: the cloud glyph is the shared SVG icon, not the Unicode cloud;
  // the dot and six-state aria-label above are unchanged.
  await expect(page.getByTestId(CLOUD).locator(".sync-cloud-icon svg")).toBeVisible();
  await expect(page.getByTestId(CLOUD)).not.toContainText("☁");
}

async function readDriveMeta(page: Page) {
  return page.evaluate(async () => {
    const open = () => new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kwankii-sync", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const request = db.transaction("meta", "readonly").objectStore("meta").get("state:google-drive");
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }) as Promise<{ lastSyncSuccessAt?: unknown } | null>;
}

async function setDriveLastSync(page: Page, timestamp: number) {
  await page.evaluate(async (ts) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kwankii-sync", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const meta = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const request = db.transaction("meta", "readonly").objectStore("meta").get("state:google-drive");
        request.onsuccess = () => resolve(request.result as Record<string, unknown> | undefined);
        request.onerror = () => reject(request.error);
      });
      if (!meta) return;
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("meta", "readwrite");
        transaction.objectStore("meta").put({ ...meta, lastSyncSuccessAt: ts });
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  }, timestamp);
}

const yesterdayLocal = () => {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.getTime();
};

const fireForegroundEvents = (page: Page) => page.evaluate(() => {
  window.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("online"));
});

test("a bare sync message asks which route", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await page.goto("/");
  const card = await askAssistant(page, "đồng bộ");
  await expect(card.getByRole("button", { name: /Google Drive/ })).toBeVisible();
  await card.getByRole("button", { name: /Cloudflare của tôi/ }).click();
  await expect(card.getByText(/Vào Cài đặt, bật Đồng bộ/)).toBeVisible();
});

test("the assistant turns on Google Drive sync and uploads revision files", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await page.goto("/");
  const card = await askAssistant(page, "đồng bộ google drive");
  await card.getByRole("button", { name: "Đăng nhập Google" }).click();
  await expect(card.getByText(/Đã bật đồng bộ Drive/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => [...files.values()].some((file) => file.name === "Kwankii"), { timeout: 15_000 }).toBeTruthy();
  await expect.poll(() => [...files.values()].filter((file) => file.name.endsWith(".json")).length, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.goto("/settings");
  await expect(page.getByText("driver@example.com")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ngắt kết nối Google Drive" })).toBeVisible();
});

test("PO-D1: a cancelled grant writes no backend and makes no Drive sync request", async ({ page }) => {
  resetFake();
  oauthMode = "cancel";
  await stubSpeech(page);
  await installFakeGoogle(page);
  await page.goto("/");
  const card = await askAssistant(page, "đồng bộ google drive");
  await card.getByRole("button", { name: "Đăng nhập Google" }).click();
  await expect(card.getByText(/Cần đăng nhập lại Google/)).toBeVisible({ timeout: 15_000 });
  const backend = await page.evaluate(() => (JSON.parse(localStorage.getItem("kwankii.sync.v1") ?? "null") as { backend?: string } | null)?.backend ?? "off");
  expect(backend).not.toBe("google-drive");
  expect(syncLists).toBe(0);
  expect([...files.values()].some((file) => file.name.endsWith(".json"))).toBe(false);
});

test("PO-D1: sync failing after the grant keeps the backend and retry syncs without signing in again", async ({ page }) => {
  resetFake();
  listFails = true;
  await stubSpeech(page);
  await installFakeGoogle(page);
  await page.goto("/");
  const card = await askAssistant(page, "đồng bộ google drive");
  await card.getByRole("button", { name: "Đăng nhập Google" }).click();
  await expect(card.getByText(/đồng bộ lần đầu chưa xong/)).toBeVisible({ timeout: 15_000 });
  const backend = await page.evaluate(() => (JSON.parse(localStorage.getItem("kwankii.sync.v1") ?? "null") as { backend?: string } | null)?.backend ?? "off");
  expect(backend).toBe("google-drive");
  expect(await page.evaluate(() => (window as unknown as { __oauthCalls?: number }).__oauthCalls ?? 0)).toBe(1);
  listFails = false;
  await card.getByRole("button", { name: "Thử lại" }).click();
  await expect(card.getByText(/đồng bộ lần đầu xong/)).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => (window as unknown as { __oauthCalls?: number }).__oauthCalls ?? 0)).toBe(1);
  const meta = await readDriveMeta(page);
  expect(typeof meta?.lastSyncSuccessAt).toBe("number");
});

test("PO-D3/PO-D4: same-day edits mark the cloud dirty with no automatic Drive request, and the icon syncs by hand", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await enableDrive(page);

  await page.waitForTimeout(600); // ADR 0064: let the debounced provider write land before the direct IDB edit
  {
    const store = await readLessonStore(page) as { lessons: { completed: boolean }[] };
    store.lessons[0].completed = true;
    await putLessonStore(page, store);
  }
  await page.goto("/");
  const cloud = page.getByTestId(CLOUD);
  await expect(cloud).toHaveAttribute("aria-label", /chưa đồng bộ\. Bấm để đồng bộ ngay/, { timeout: 15_000 });
  const box = await cloud.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(48);
  expect(box?.height).toBeGreaterThanOrEqual(48);

  const before = syncLists;
  await fireForegroundEvents(page);
  await page.waitForTimeout(2_500);
  expect(syncLists).toBe(before);

  await cloud.click();
  await expect(cloud).toHaveAttribute("aria-label", /đã đồng bộ\. Bấm để đồng bộ ngay/, { timeout: 15_000 });
  expect(syncLists).toBe(before + 1);
});

test("PO-D2: a due end-of-day run syncs once, then same-day foreground events stay silent", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await enableDrive(page);

  await setDriveLastSync(page, yesterdayLocal());
  const before = syncLists;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => syncLists, { timeout: 15_000 }).toBe(before + 1);
  await expect(page.getByTestId(CLOUD)).toHaveAttribute("aria-label", /đã đồng bộ\. Bấm để đồng bộ ngay/, { timeout: 15_000 });
  await expect(page.getByTestId(CLOUD)).toContainText("Đã đồng bộ");
  await expect(page.getByTestId(CLOUD).locator(".sync-dot-clean")).toBeVisible();

  await fireForegroundEvents(page);
  await page.waitForTimeout(1_500);
  expect(syncLists).toBe(before + 1);
  const meta = await readDriveMeta(page);
  expect((meta?.lastSyncSuccessAt as number) > yesterdayLocal()).toBe(true);
});

test("PO-D2/PO-D6: offline at EOD due pends without toasts, and coming back online retries exactly once", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await enableDrive(page);

  await setDriveLastSync(page, yesterdayLocal());
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(1_500);
  const before = syncLists;
  expect(await page.locator(".toast").count()).toBe(0);
  await expect(page.getByTestId(CLOUD)).toBeDisabled({ timeout: 15_000 });

  await page.goto("/settings");
  await expect(page.getByText(/Chưa đồng bộ cuối ngày lên Drive/)).toBeVisible({ timeout: 15_000 });

  await page.context().setOffline(false);
  await expect.poll(() => syncLists, { timeout: 25_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(2_500);
  expect(syncLists).toBe(before + 1);
});

test("PO-D3: the cloud icon shows syncing, error to Settings, and offline disabled states", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await enableDrive(page);
  const cloud = page.getByTestId(CLOUD);

  listDelayMs = 1_500;
  await cloud.click();
  await expect(cloud).toHaveAttribute("aria-label", /Đang đồng bộ Drive/, { timeout: 15_000 });
  await expect(cloud).toBeDisabled();
  listDelayMs = 0;
  await expect(cloud).toHaveAttribute("aria-label", /đã đồng bộ\. Bấm để đồng bộ ngay/, { timeout: 15_000 });

  listFails = true;
  await cloud.click();
  await expect(cloud).toHaveAttribute("aria-label", /lỗi\. Mở Cài đặt/, { timeout: 15_000 });
  await cloud.click();
  await expect(page).toHaveURL(/\/settings/, { timeout: 15_000 });
  listFails = false;

  await page.context().setOffline(true);
  await expect(page.getByTestId(CLOUD)).toBeDisabled({ timeout: 15_000 });
  await expect(page.getByTestId(CLOUD)).toHaveAttribute("aria-label", /Mất mạng/, { timeout: 15_000 });
  await page.context().setOffline(false);
});

test("PO-D7: triggers arriving during a run coalesce into at most one bù run, then stop", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await enableDrive(page);

  await setDriveLastSync(page, yesterdayLocal());
  listDelayMs = 1_200;
  const before = syncLists;
  await page.getByTestId(CLOUD).click();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => syncLists, { timeout: 20_000 }).toBe(before + 2);

  await setDriveLastSync(page, yesterdayLocal());
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(3_000);
  expect(syncLists).toBe(before + 2);
  listDelayMs = 0;
});

test("PO-D4: the Cloudflare backend keeps its old immediate foreground sync and shows the cloud icon", async ({ page }) => {
  resetFake();
  await stubSpeech(page);
  let workerLists = 0;
  await page.route("https://worker.test/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/health") return route.fulfill({ json: { features: ["sync", "tts"] } });
    if (url.pathname === "/sync" && request.method() === "GET") {
      workerLists += 1;
      return route.fulfill({ json: { keys: [], complete: true } });
    }
    if (url.pathname.startsWith("/sync/")) return route.fulfill({ json: {} });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.addInitScript(() => {
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: true, url: "https://worker.test", key: "test-key", storeClips: true }));
    localStorage.setItem("kwankii.sync.v1", JSON.stringify({ backend: "cloudflare", audioEnabled: false }));
  });
  await page.goto("/");
  await expect.poll(() => workerLists, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(page.getByTestId(CLOUD)).toHaveCount(1);
  await expect(page.getByTestId(CLOUD)).toHaveAttribute("data-backend", "cloudflare");
  const before = workerLists;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => workerLists, { timeout: 15_000 }).toBeGreaterThan(before);
});

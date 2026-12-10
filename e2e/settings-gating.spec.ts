import { expect, Page, test } from "@playwright/test";

type CloudSeed = { enabled: boolean; url: string; key: string; storeClips: boolean } | null;
type SyncSeed = { backend: string; audioEnabled: boolean; driveEmail?: string } | null;

const VALID_CLOUD: NonNullable<CloudSeed> = { enabled: false, url: "https://worker.test", key: "test-key", storeClips: true };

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
        getVoices: () => [
          { voiceURI: "en-a", name: "Alice", lang: "en-US" },
          { voiceURI: "vi-a", name: "Linh", lang: "vi-VN" },
        ],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

async function seed(page: Page, opts: { cloud?: CloudSeed; sync?: SyncSeed } = {}) {
  await page.addInitScript(({ cloud, sync }) => {
    if (cloud) localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify(cloud));
    if (sync) localStorage.setItem("kwankii.sync.v1", JSON.stringify(sync));
  }, opts);
}

const cfToggle = (page: Page) => page.getByTestId("cf-toggle");
const qrButton = (page: Page) => page.getByRole("button", { name: "Chuyển sang điện thoại bằng mã QR" });
const workerSyncToggle = (page: Page) => page.getByLabel("Bật sao chép bài và tiến độ sang máy khác");
const driveAudioToggle = (page: Page) => page.getByLabel("Sao chép bản ghi âm và câu giọng đọc trên mạng");
const driveDisconnect = (page: Page) => page.getByRole("button", { name: "Ngắt kết nối Google Drive" });

test("PO-T1: a fresh profile sees only the core cards", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");

  // core always present: voices, appearance, backup, and the always-on danger row
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Tối" })).toBeVisible();
  await expect(page.getByTestId("import-file")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Xóa các câu giọng đọc đã lưu trên máy này" })).toBeVisible();
  for (const heading of ["Học tập & Âm thanh", "Giao diện & Ứng dụng", "Dữ liệu của bạn", "Phần cần cẩn thận"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }

  // nothing feature-specific: no Advanced tier, no Cloudflare card, QR, Worker sync, Drive, feed, or remote-delete row
  await expect(page.getByRole("heading", { name: "Phần cài thêm — dành cho người muốn thêm thứ khác; không bấm cũng học bình thường" })).toHaveCount(0);
  await expect(cfToggle(page)).toHaveCount(0);
  await expect(qrButton(page)).toHaveCount(0);
  await expect(workerSyncToggle(page)).toHaveCount(0);
  await expect(driveDisconnect(page)).toHaveCount(0);
  await expect(page.getByTestId("feed-setting")).toHaveCount(0);
  await expect(page.getByText("Xóa bản đã sao chép trên chỗ lưu trên mạng (Worker) của bạn trên Cloudflare")).toHaveCount(0);
  await expect(page.getByText("Xóa bản đã sao chép trên Google Drive")).toHaveCount(0);
});

const cloudCases: { name: string; cloud: CloudSeed; valid: boolean }[] = [
  { name: "no cloud config", cloud: null, valid: false },
  { name: "non-https Worker URL", cloud: { enabled: true, url: "http://worker.test", key: "test-key", storeClips: true }, valid: false },
  { name: "missing app key", cloud: { enabled: false, url: "https://worker.test", key: "", storeClips: true }, valid: false },
  { name: "valid config with cloud voice off (publish-only)", cloud: { enabled: false, url: "https://worker.test", key: "test-key", storeClips: true }, valid: true },
  { name: "valid config with cloud voice on", cloud: { enabled: true, url: "https://worker.test", key: "test-key", storeClips: true }, valid: true },
];

for (const { name, cloud, valid } of cloudCases) {
  test(`PO-T2/T4/T9/T10: cloud config "${name}" with sync off`, async ({ page }) => {
    await stubSpeech(page);
    await seed(page, { cloud, sync: { backend: "off", audioEnabled: false } });
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");

    if (valid) {
      await expect(cfToggle(page)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Phần cài thêm — dành cho người muốn thêm thứ khác; không bấm cũng học bình thường" })).toBeVisible();
      await expect(qrButton(page)).toBeVisible();
      await expect(workerSyncToggle(page)).toBeVisible();
      await expect(workerSyncToggle(page)).not.toBeChecked();
      await expect(page.getByText("Xóa bản đã sao chép trên chỗ lưu trên mạng (Worker) của bạn trên Cloudflare")).toBeVisible();
    } else {
      await expect(cfToggle(page)).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Phần cài thêm — dành cho người muốn thêm thứ khác; không bấm cũng học bình thường" })).toHaveCount(0);
      await expect(qrButton(page)).toHaveCount(0);
      await expect(workerSyncToggle(page)).toHaveCount(0);
      await expect(page.getByText("Xóa bản đã sao chép trên chỗ lưu trên mạng (Worker) của bạn trên Cloudflare")).toHaveCount(0);
    }
    // Drive stays hidden in every cloud-only case, and the core never changes
    await expect(driveDisconnect(page)).toHaveCount(0);
    await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
    await expect(page.getByTestId("import-file")).toHaveCount(1);
  });
}

test("PO-T3/T4: backend google-drive shows Drive and hides Worker sync, cloud card stays", async ({ page }) => {
  await stubSpeech(page);
  await seed(page, { cloud: VALID_CLOUD, sync: { backend: "google-drive", audioEnabled: true, driveEmail: "driver@example.com" } });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");

  await expect(driveAudioToggle(page)).toBeVisible();
  await expect(page.getByText("driver@example.com")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ngắt kết nối Google Drive" })).toBeVisible();
  await expect(workerSyncToggle(page)).toHaveCount(0);
  await expect(cfToggle(page)).toBeVisible();
  await expect(qrButton(page)).toBeVisible();
  await expect(page.getByText("Xóa bản đã sao chép trên Google Drive")).toBeVisible();
  await expect(page.getByText("Xóa bản đã sao chép trên chỗ lưu trên mạng (Worker) của bạn trên Cloudflare")).toBeVisible();
});

test("PO-T4: backend cloudflare without a saved Worker still shows the broken Worker sync block, disabled", async ({ page }) => {
  await stubSpeech(page);
  await seed(page, { sync: { backend: "cloudflare", audioEnabled: false } });
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");

  await expect(workerSyncToggle(page)).toBeVisible();
  await expect(workerSyncToggle(page)).toBeDisabled();
  await expect(cfToggle(page)).toHaveCount(0);
  await expect(driveDisconnect(page)).toHaveCount(0);
});

test("PO-T2: a #cloud= link still lands while the Cloudflare card is hidden", async ({ page }) => {
  await stubSpeech(page);
  const fragment = Buffer.from(JSON.stringify({ u: "https://worker.test", k: "link-key" })).toString("base64url");
  page.once("dialog", (dialog) => dialog.accept());
  await page.goto(`/settings#cloud=${fragment}`);
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");

  await expect(cfToggle(page)).toBeVisible();
  await expect(page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)")).toHaveValue("https://worker.test");
  await expect(page.getByLabel("Mã của app (app key — mã riêng của bạn, đừng chia sẻ)")).toHaveValue("link-key");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("kwankii.cloudvoice.v1") ?? "null") as { url: string; key: string });
  expect(saved).toEqual({ enabled: true, url: "https://worker.test", key: "link-key", storeClips: true });
});

test("PO-T8: a #feed= link still lands while the feed block is hidden", async ({ page }) => {
  await stubSpeech(page);
  const fragment = Buffer.from(JSON.stringify({ u: "https://feed.test", t: "feed-token" })).toString("base64url");
  page.once("dialog", (dialog) => dialog.accept());
  await page.goto(`/settings#feed=${fragment}`);
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");
  await expect(page.getByTestId("feed-setting")).toContainText("feed.test");
});

test("PO-T11: enabling Cloudflare and Drive while Settings is open shows the blocks without a reload", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await expect(cfToggle(page)).toHaveCount(0);

  // the assistant saves the Worker through writeCloudConfig, which dispatches kwankii:cloud-config
  await page.evaluate(() => {
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: false, url: "https://worker.test", key: "test-key", storeClips: true }));
    window.dispatchEvent(new Event("kwankii:cloud-config"));
  });
  await expect(cfToggle(page)).toBeVisible();
  await expect(page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)")).toHaveValue("https://worker.test");
  await expect(workerSyncToggle(page)).toBeVisible();

  // the assistant turns Drive on through writeSyncPreferences, which dispatches kwankii:sync-preferences
  await page.evaluate(() => {
    localStorage.setItem("kwankii.sync.v1", JSON.stringify({ backend: "google-drive", audioEnabled: true, driveEmail: "driver@example.com" }));
    window.dispatchEvent(new Event("kwankii:sync-preferences"));
  });
  await expect(driveAudioToggle(page)).toBeVisible();
  await expect(workerSyncToggle(page)).toHaveCount(0);

  // a pref changed in another tab arrives through the storage event
  await page.evaluate(() => {
    localStorage.setItem("kwankii.sync.v1", JSON.stringify({ backend: "off", audioEnabled: false }));
    window.dispatchEvent(new Event("storage"));
  });
  await expect(driveDisconnect(page)).toHaveCount(0);
  await expect(workerSyncToggle(page)).toBeVisible();
});

test("settings search filters visible rows, hides empty groups, clearing restores all", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const search = page.getByTestId("settings-search");
  await expect(search).toBeVisible();
  await search.fill("giao diện");
  // matching group stays, non-matching group (heading + voice rows) is hidden
  await expect(page.getByRole("heading", { name: "Giao diện & Ứng dụng" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Tối" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Học tập & Âm thanh" })).toBeHidden();
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeHidden();
  await expect(page.getByTestId("settings-no-match")).toBeHidden();
  // a query matching nothing shows the no-match note and hides every group
  // Why: a novice who mistypes must not have to delete the query by hand —
  // the labeled ≥48px "Hiện lại tất cả" button clears it in one tap (ADR 0071).
  await search.fill("zzz-khong-co-xyz");
  await expect(page.getByTestId("settings-no-match")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Giao diện & Ứng dụng" })).toBeHidden();
  const reset = page.getByTestId("settings-reset-search");
  await expect(reset).toBeVisible();
  await expect(reset).toHaveText("Hiện lại tất cả");
  const resetBox = await reset.boundingBox();
  expect(resetBox?.height ?? 0, "reset-search button is at least 48px tall").toBeGreaterThanOrEqual(48);
  await reset.click();
  await expect(search).toHaveValue("");
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Học tập & Âm thanh" })).toBeVisible();
  await expect(page.getByTestId("settings-no-match")).toBeHidden();
});

test("settings version footer: visible empty/matching search, hidden otherwise, tap opens diagnostics", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const footer = page.getByTestId("app-version-footer");
  await expect(footer).toBeVisible();
  await expect(page.getByTestId("app-version-line")).toContainText(/KwanTalk · v/);
  const search = page.getByTestId("settings-search");
  for (const q of ["phiên bản", "version", "about"]) {
    await search.fill(q);
    await expect(footer).toBeVisible();
    await expect(page.getByTestId("settings-no-match")).toBeHidden();
  }
  await search.fill("zzz-khong-co-xyz");
  await expect(footer).toBeHidden();
  await expect(page.getByTestId("settings-no-match")).toBeVisible();
  await search.fill("");
  await expect(footer).toBeVisible();
  await page.getByTestId("app-version-line").click();
  await expect(page.getByTestId("app-version-diag")).toBeVisible();
  await expect(page.getByTestId("app-version-diag")).toContainText("Asia/Ho_Chi_Minh");
});

test("version line opens recent-changes popup, Esc closes and returns focus (ADR 0078)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const btn = page.getByTestId("app-version-line");
  await expect(btn).toBeVisible();
  await btn.click();
  const modal = page.getByTestId("recent-changes-modal");
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("heading", { name: "Thay đổi gần đây" })).toBeVisible();
  await expect(page.getByTestId("app-version-diag")).toContainText("Asia/Ho_Chi_Minh");
  const items = page.getByTestId("recent-change");
  const count = await items.count();
  expect(count, "at most 20 baked entries").toBeLessThanOrEqual(20);
  if (count > 0) {
    await expect(items.first()).toContainText(/\d{4}-\d{2}-\d{2}/);
    const selected = await items.first().evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      return sel?.toString() ?? "";
    });
    expect(selected.trim().length).toBeGreaterThan(0);
  } else {
    await expect(modal).toContainText("Chưa có dữ liệu thay đổi");
  }
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(btn).toBeFocused();
  const search = page.getByTestId("settings-search");
  await search.fill("phiên bản");
  await expect(page.getByTestId("app-version-footer")).toBeVisible();
});

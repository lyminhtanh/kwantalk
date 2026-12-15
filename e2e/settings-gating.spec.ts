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

test("PO-T1: a fresh profile sees core cards plus not-connected sync/cloud rows (ADR 0170)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");

  // core always present: voices, appearance, backup, and the always-on danger row
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Tối" })).toBeVisible();
  await expect(page.getByTestId("import-file")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Xóa các câu giọng đọc đã lưu trên máy này" })).toBeVisible();
  for (const heading of ["Giọng đọc & phát", "Nhìn cho dễ đọc", "Bài của tôi: đồng bộ & sao lưu", "Nguy hiểm — xoá là mất"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }

  // ADR 0170 (audit finding #8): sync/cloud rows are visible in the not-connected
  // state instead of hidden — disabled toggle + expandable Cloudflare form, but
  // nothing is configured: QR, Drive, feed, and remote-delete rows stay absent.
  await expect(page.getByRole("heading", { name: "Phần cài thêm — dành cho người muốn thêm thứ khác; không bấm cũng học bình thường" })).toBeVisible();
  await expect(cfToggle(page)).toBeVisible();
  await expect(page.getByText("Chưa kết nối").first()).toBeVisible();
  await page.getByTestId("cf-toggle").click();
  await expect(page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)")).toHaveValue("");
  await expect(qrButton(page)).toHaveCount(0);
  await expect(workerSyncToggle(page)).toBeVisible();
  await expect(workerSyncToggle(page)).toBeDisabled();
  await expect(workerSyncToggle(page)).not.toBeChecked();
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
      // invalid/absent config: same not-connected rows as PO-T1 (ADR 0170), still
      // no QR or remote-delete; the sync toggle stays disabled and unchecked.
      await expect(cfToggle(page)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Phần cài thêm — dành cho người muốn thêm thứ khác; không bấm cũng học bình thường" })).toBeVisible();
      await expect(qrButton(page)).toHaveCount(0);
      await expect(workerSyncToggle(page)).toBeVisible();
      await expect(workerSyncToggle(page)).toBeDisabled();
      await expect(workerSyncToggle(page)).not.toBeChecked();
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
  // ADR 0170: the Cloudflare form is shown (empty) instead of hidden.
  await expect(cfToggle(page)).toBeVisible();
  await page.getByTestId("cf-toggle").click();
  await expect(page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)")).toHaveValue("");
  await expect(driveDisconnect(page)).toHaveCount(0);
});

test("PO-T2: a #cloud= link still lands when the Cloudflare form starts empty", async ({ page }) => {
  await stubSpeech(page);
  const fragment = Buffer.from(JSON.stringify({ u: "https://worker.test", k: "link-key" })).toString("base64url");
  await page.goto(`/settings#cloud=${fragment}`);
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");
  await page.getByTestId("confirm-dialog-yes").click();

  await expect(cfToggle(page)).toBeVisible();
  await page.getByTestId("cf-toggle").click();
  await expect(page.getByLabel("Địa chỉ chỗ lưu trên mạng (Worker)")).toHaveValue("https://worker.test");
  await expect(page.getByLabel("Mã của app (app key — mã riêng của bạn, đừng chia sẻ)")).toHaveValue("link-key");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("kwankii.cloudvoice.v1") ?? "null") as { url: string; key: string });
  expect(saved).toEqual({ enabled: true, url: "https://worker.test", key: "link-key", storeClips: true });
});

test("PO-T8: a #feed= link still lands while the feed block is hidden", async ({ page }) => {
  await stubSpeech(page);
  const fragment = Buffer.from(JSON.stringify({ u: "https://feed.test", t: "feed-token" })).toString("base64url");
  await page.goto(`/settings#feed=${fragment}`);
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe("");
  await page.getByTestId("confirm-dialog-yes").click();
  await expect(page.getByTestId("feed-setting")).toContainText("feed.test");
});

test("PO-T11: enabling Cloudflare and Drive while Settings is open shows the blocks without a reload", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  // ADR 0170: fresh profile shows the not-connected Cloudflare form.
  await expect(cfToggle(page)).toBeVisible();

  // the assistant saves the Worker through writeCloudConfig, which dispatches kwankii:cloud-config
  await page.evaluate(() => {
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: false, url: "https://worker.test", key: "test-key", storeClips: true }));
    window.dispatchEvent(new Event("kwankii:cloud-config"));
  });
  await expect(cfToggle(page)).toBeVisible();
  await page.getByTestId("cf-toggle").click();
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
  await expect(page.getByRole("heading", { name: "Nhìn cho dễ đọc" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Tối" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Giọng đọc & phát" })).toBeHidden();
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeHidden();
  await expect(page.getByTestId("settings-no-match")).toBeHidden();
  // a query matching nothing shows the no-match note and hides every group
  // Why: a novice who mistypes must not have to delete the query by hand —
  // the labeled ≥48px "Hiện lại tất cả" button clears it in one tap (ADR 0071).
  await search.fill("zzz-khong-co-xyz");
  await expect(page.getByTestId("settings-no-match")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nhìn cho dễ đọc" })).toBeHidden();
  const reset = page.getByTestId("settings-reset-search");
  await expect(reset).toBeVisible();
  await expect(reset).toHaveText("Hiện lại tất cả");
  const resetBox = await reset.boundingBox();
  expect(resetBox?.height ?? 0, "reset-search button is at least 48px tall").toBeGreaterThanOrEqual(48);
  await reset.click();
  await expect(search).toHaveValue("");
  await expect(page.getByLabel("Giọng tiếng Anh")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Giọng đọc & phát" })).toBeVisible();
  await expect(page.getByTestId("settings-no-match")).toBeHidden();
});

test("settings version footer: visible empty/matching search, hidden otherwise, tap opens recent-changes popup", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const footer = page.getByTestId("app-version-footer");
  await expect(footer).toBeVisible();
  // ADR 0080: footer face names the action (“Thay đổi gần đây”) + version, no unexplained (hash).
  await expect(page.getByTestId("app-version-line")).toContainText(/Thay đổi gần đây · v/);
  await expect(page.getByTestId("app-version-line")).not.toContainText(/\(\w{7}\)/);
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
  await expect(page.getByTestId("recent-changes-modal")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Thay đổi gần đây");
  // ADR 0079: technical Build/Commit/Mode diagnostics are gone; one small version line + reload remain.
  await expect(page.getByTestId("app-version-diag")).toContainText(/KwanTalk · v/);
  await expect(page.getByTestId("app-version-diag")).not.toContainText(/Build:|Commit:|Mode:|Asia\/Ho_Chi_Minh/);
  const list = page.getByTestId("recent-changes-list");
  if (await list.count()) {
    const items = list.locator("li");
    expect(await items.count()).toBeGreaterThan(0);
    expect(await items.count()).toBeLessThanOrEqual(20);
    // Grouped by kind (ADR 0079): at least one localised heading precedes its items.
    const headings = list.locator(".recent-changes-group-title");
    expect(await headings.count()).toBeGreaterThan(0);
    const groupNames = [/Tính năng mới/, /Sửa lỗi/, /Cải tiến/, /^Khác$/];
    const seen = (await headings.allTextContents()).join(" | ");
    expect(groupNames.some((re) => re.test(seen)), `group heading in: ${seen}`).toBe(true);
  } else {
    await expect(page.getByTestId("recent-changes-empty")).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("recent-changes-modal")).toBeHidden();
  await page.getByTestId("app-version-line").click();
  await page.getByTestId("recent-changes-modal").click({ position: { x: 2, y: 2 } });
  await expect(page.getByTestId("recent-changes-modal")).toBeHidden();
});

// ADR 0081: on a phone viewport the list inside "Thay đổi gần đây" must scroll
// by touch (its grid/flex item must be allowed to shrink), and Đóng stays
// visible — a real-user screenshot showed a long list overflowing with a
// swipe that did nothing and the close button pushed to the edge.
test("recent-changes popup: list scrolls on phone viewport and Close stays visible", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 500 });
  await stubSpeech(page);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("app-version-line").click();
  await expect(page.getByTestId("recent-changes-modal")).toBeVisible();
  const list = page.getByTestId("recent-changes-list");
  await expect(list).toBeVisible();
  const probe = await list.evaluate((el) => {
    const cs = getComputedStyle(el);
    const dialog = el.closest(".modal");
    const before = el.scrollTop;
    el.scrollTop = el.scrollHeight;
    return { overflowY: cs.overflowY, touchAction: cs.touchAction, scrollable: el.scrollHeight > el.clientHeight, moved: el.scrollTop > before, clientH: el.clientHeight, scrollH: el.scrollHeight, dialogDisplay: dialog ? getComputedStyle(dialog).display : "", dialogOverflow: dialog ? getComputedStyle(dialog).overflowY : "" };
  });
  // Regression (ADR 0103): .modal{display:grid} silently overrode the flex
  // rule, so the list grew to full height and never scrolled on a phone.
  expect(probe.dialogDisplay).toBe("flex");
  expect(probe.dialogOverflow).toBe("hidden");
  expect(probe.scrollable, `list must overflow its pane on a small phone: ${JSON.stringify(probe)}`).toBe(true);
  expect(probe.overflowY).toMatch(/auto|scroll/);
  expect(probe.moved, "list scrollTop must change").toBe(true);
  expect(probe.touchAction).toContain("pan-y");
  // Real wheel/touch-style scroll over the list moves scrollTop back up.
  await list.evaluate((el) => { el.scrollTop = 0; });
  const box2 = await list.boundingBox();
  await page.mouse.move(box2!.x + box2!.width / 2, box2!.y + box2!.height / 2);
  await page.mouse.wheel(0, 600);
  await expect.poll(async () => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const close = page.getByRole("button", { name: "Đóng" });
  const box = await close.boundingBox();
  expect(box, "close button has a box").not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(500);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  await close.click();
  await expect(page.getByTestId("recent-changes-modal")).toBeHidden();
});

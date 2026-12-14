import { expect, Page, test } from "@playwright/test";

/** Speech completes instantly; no Translator API, so local previews stay English-only unless paired. */
async function stubBrowser(page: Page, opts: { cloud?: boolean } = {}) {
  await page.addInitScript((withCloud) => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "Translator", { value: undefined, configurable: true });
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
    if (withCloud) localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: true, url: "https://voice.test", key: "secret-key", storeClips: true }));
  }, opts.cloud ?? true);
}

type RefineState = { calls: { transcript: string; stripFillers: boolean; langs?: { practice: string; meaning: string; reason: string } }[]; status: number };

/** A fake Worker offering ai-refine; the refine route answers from `state.items`. */
async function fakeRefineWorker(page: Page, state: RefineState & { items: unknown[] }) {
  await page.route("https://voice.test/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith("/health")) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ok: true, features: ["tts", "ai-review", "ai-refine"] }) });
    if (request.url().endsWith("/ai/refine")) {
      state.calls.push(request.postDataJSON() as RefineState["calls"][number]);
      if (state.status !== 200) return route.fulfill({ status: state.status, headers: cors, body: "{}" });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ items: state.items }) });
    }
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "audio/mpeg" }, body: "MP3" });
  });
}

async function openAdvanced(page: Page) {
  const open = page.getByRole("button", { name: "Đóng tuỳ chọn nâng cao" });
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await open.isVisible().catch(() => false)) return;
    await page.getByRole("button", { name: "Tuỳ chọn nâng cao" }).click();
    await open.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined);
  }
}

const RAW = "um so we need business uit sign off today\nand the mba should review the elt plan before the sprint";
const TRANSFORMED = "So we need business uit sign off today and the mba should review the elt plan before the sprint.";

test("smart split uses Gemma when the Worker offers it, and the local preview can be restored", async ({ page }) => {
  await stubBrowser(page);
  const state: RefineState & { items: unknown[] } = {
    calls: [], status: 200,
    items: [
      { en: "We need business UAT sign-off today.", vi: "Hôm nay cần duyệt UAT với bộ phận kinh doanh." },
      { en: "The BA should review the ELT plan before the sprint.", vi: "BA nên xem kế hoạch ELT trước sprint." },
    ],
  };
  await fakeRefineWorker(page, state);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");

  // no up-front mode choice anymore
  await expect(page.getByRole("radio", { name: "Cloudflare Gemma" })).toHaveCount(0);
  await page.getByLabel("Câu cần học").fill(RAW);
  await openAdvanced(page);
  await expect(page.getByLabel("Bỏ từ đệm như “um, uh” khi tách câu")).toBeChecked();

  await page.getByRole("button", { name: "Tách câu thông minh" }).click();
  await expect(page.getByTestId("refine-note")).toContainText("Đã chuẩn hóa xong: 2 câu");
  await expect(page.getByLabel("Câu cần học")).toHaveValue(TRANSFORMED);
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("We need business UAT sign-off today.");
  await expect(page.getByLabel("Nghĩa tiếng Việt 1", { exact: true })).toHaveValue("Hôm nay cần duyệt UAT với bộ phận kinh doanh.");
  await expect(page.getByLabel("Câu tiếng Anh 2", { exact: true })).toHaveValue("The BA should review the ELT plan before the sprint.");

  expect(state.calls).toHaveLength(1);
  expect(state.calls[0].transcript).toContain("business uit");
  expect(state.calls[0].stripFillers).toBe(true);
  expect(state.calls[0].langs).toEqual({ practice: "en", meaning: "vi", reason: "vi" });

  await page.getByRole("button", { name: "Khôi phục bản chép thô" }).click();
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue(TRANSFORMED);
  await expect(page.getByLabel("Nghĩa tiếng Việt 1", { exact: true })).toHaveValue("");
  await expect(page.getByLabel(/^Câu tiếng Anh \d+$/)).toHaveCount(1);
});

test("when Gemma fails, the local smart-split preview stays and the note names the fallback", async ({ page }) => {
  await stubBrowser(page);
  const state: RefineState & { items: unknown[] } = { calls: [], status: 502, items: [] };
  await fakeRefineWorker(page, state);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill(RAW);
  await openAdvanced(page);

  await page.getByRole("button", { name: "Tách câu thông minh" }).click();
  await expect(page.getByTestId("refine-note")).toContainText("giữ bản không AI");
  await expect(page.getByTestId("refine-note")).toContainText("chưa chuẩn hóa được");
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue(TRANSFORMED);
  await expect(page.getByRole("button", { name: "Khôi phục bản chép thô" })).toHaveCount(0);
});

test("without a Worker, smart split merges and cleans by rule, pipe lines stay paired, cards merge, and the sticky bar saves", async ({ page }) => {
  await stubBrowser(page, { cloud: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("That being said I might pass to Jeanette,\nand Al to go through the plan before the sprint review meeting today.\nHello there. | Xin chào.");
  await openAdvanced(page);

  await page.getByRole("button", { name: "Tách câu thông minh" }).click();
  await expect(page.getByTestId("refine-note")).toContainText("Đã tách theo quy tắc: 2 câu");
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true }))
    .toHaveValue("That being said I might pass to Jeanette, and Al to go through the plan before the sprint review meeting today.");
  await expect(page.getByLabel("Nghĩa tiếng Việt 2", { exact: true })).toHaveValue("Xin chào.");

  await page.getByRole("button", { name: "Gộp câu sau" }).first().click();
  await expect(page.getByLabel(/^Câu tiếng Anh \d+$/)).toHaveCount(1);
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue(/today\. Hello there\.$/);
  await expect(page.getByLabel("Nghĩa tiếng Việt 1", { exact: true })).toHaveValue("Xin chào.");

  await expect(page.locator(".save-bar")).toContainText("1 câu");
  // ADR 0068: the CTA now names the kept count, so the old plain "Lưu bài học" name is gone.
  await page.locator(".save-bar").getByRole("button", { name: "Lưu thành bài học (1 câu)" }).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect(page.getByText(/Đã lưu bài/)).toBeVisible();
  await expect(page.locator(".save-bar")).toHaveCount(0);
});

test("source tabs meet the 48px touch target at 390px and 768px (ADR 0072)", async ({ page }) => {
  await stubBrowser(page, { cloud: false });
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/import");
    await page.waitForLoadState("networkidle");
    const tab = page.locator(".import-tab").first();
    await expect(tab).toBeVisible();
    const box = (await tab.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
  }
});

test("the toolbar shows line metadata and clear-all wipes the draft", async ({ page }) => {
  await stubBrowser(page, { cloud: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("One line here.\nAnother line follows.");
  await expect(page.getByText(/2 dòng/)).toBeVisible();

  await openAdvanced(page);
  await page.getByRole("button", { name: "Xóa hết" }).click();
  await expect(page.getByText(/Xoá thật chứ/)).toBeVisible();
  await expect(page.getByLabel("Câu cần học")).toHaveValue("One line here.\nAnother line follows.");
  await page.getByRole("button", { name: "Giữ lại" }).click();
  await page.getByRole("button", { name: "Xóa hết" }).click();
  await page.getByRole("button", { name: "Xóa hết" }).last().click();
  await expect(page.getByLabel("Câu cần học")).toHaveValue("");
  await expect(page.getByText(/0 dòng/)).toBeVisible();
});

test("beginner path at 390px: paste, listen, prominent save; advanced stays closed by default", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubBrowser(page, { cloud: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");

  // default view (ADR 0056): source tabs are peer choices on the main path, but no advanced controls, no clear-all near save
  await expect(page.getByRole("button", { name: "Tách câu thông minh" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Văn bản" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Ghi âm bằng micro" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Tải âm thanh" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xóa hết" })).toHaveCount(0);
  await expect(page.getByLabel("Câu cần học")).toBeVisible();

  await page.getByLabel("Câu cần học").fill("Hello there. | Xin chào.");
  await page.getByTestId("import-parse-btn").click();
  const save = page.locator(".save-bar").getByRole("button", { name: "Lưu thành bài học (1 câu)" });
  await expect(save).toBeVisible();
  const box = await save.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(52);

  // opening advanced reveals the old features, still usable
  await openAdvanced(page);
  await expect(page.getByRole("button", { name: "Tách câu thông minh" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Ghi âm bằng micro" })).toBeVisible();
});

// ADR 0068: on the review screen an unticked sentence stays out of the saved
// lesson, translations can be hidden while checking the source, and the CTA
// counts only the kept sentences.
test("review ticks: unticked sentence is excluded, translation toggle is display-only, CTA counts kept", async ({ page }) => {
  await stubBrowser(page, { cloud: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("Hello there. | Xin chào.\nHow are you. | Bạn khỏe không?\nI am fine. | Tôi khỏe.");
  await page.getByTestId("import-parse-btn").click();
  await expect(page.getByLabel(/^Câu tiếng Anh \d+$/)).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Lưu thành bài học (3 câu)" })).toBeVisible();

  await page.getByRole("button", { name: "Ẩn bản dịch" }).click();
  await expect(page.getByLabel(/^Nghĩa tiếng Việt \d+$/)).toHaveCount(0);
  await expect(page.getByLabel(/^Câu tiếng Anh \d+$/)).toHaveCount(3);
  await page.getByRole("button", { name: "Hiện bản dịch" }).click();
  await expect(page.getByLabel("Nghĩa tiếng Việt 2", { exact: true })).toHaveValue("Bạn khỏe không?");

  await page.getByLabel("Giữ câu 2 trong bài lưu").click();
  await expect(page.getByRole("button", { name: "Lưu thành bài học (2 câu)" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu thành bài học (2 câu)" }).click();
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect(page.getByText(/Đã lưu bài/)).toBeVisible();

  await page.goto("/my-lessons");
  await expect(page.getByText("Hello there.")).toBeVisible();
  // The library card names the lesson by its first sentence and counts its sentences; it does not list them all.
  await expect(page.getByText(/2 câu/)).toBeVisible();
  await expect(page.getByText("How are you.")).toHaveCount(0);
});

// ADR 0058: the subtitle paste hint must sit directly above the textarea on
// the main path (a novice walk missed it below the box), as a single merged
// line — not duplicated above and below.
test("import paste hint sits above the textarea as one merged line (ADR 0058)", async ({ page }) => {
  await stubBrowser(page, { cloud: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");

  const hint = page.getByTestId("import-subtitle-hint");
  await expect(hint).toHaveCount(1);
  // PO clarity fix: long subtitle instructions collapse behind a details
  // summary (closed by default); the textarea + primary CTA stay uncluttered.
  const details = page.locator(".import-subtitle-details");
  await expect(page.locator(".import-subtitle-details summary")).toBeVisible();
  await expect(hint).toBeHidden();
  await details.locator("summary").click();
  await expect(hint).toContainText("Dán cả đoạn phụ đề chép sẵn cũng được");
  await expect(hint).toContainText("máy tự bỏ số thứ tự và giờ chạy");
  const order = await page.evaluate(() => {
    const h = document.querySelector('[data-testid="import-subtitle-hint"]');
    const ta = document.querySelector("#lesson-lines");
    if (!h || !ta) return null;
    return !!(h.compareDocumentPosition(ta) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order, "hint must precede the textarea in DOM order").toBe(true);
});

// ADR 0096: English-only paste must not look unsavable. The kept-count line
// says a missing Vietnamese meaning is fine.
test("English-only paste: count line says missing meaning still saves (ADR 0096)", async ({ page }) => {
  await stubBrowser(page, { cloud: false });
  await page.goto("/import");
  await page.waitForLoadState("networkidle");

  await page.getByLabel("Câu cần học").fill("I would like a cup of coffee.");
  await page.getByTestId("import-parse-btn").click();
  await expect(page.getByText("1 câu đã nhận — thiếu nghĩa vẫn lưu được")).toBeVisible();
  await expect(page.getByText(/hợp lệ/)).toHaveCount(0);
});

import { expect, Page, test } from "@playwright/test";

/** Speech completes instantly; no Translator API, so the no-AI preview stays English-only. */
async function stubBrowser(page: Page) {
  await page.addInitScript(() => {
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
    localStorage.setItem("kwankii.cloudvoice.v1", JSON.stringify({ enabled: true, url: "https://voice.test", key: "secret-key", storeClips: true }));
  });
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

const RAW = "um so we need business uit sign off today\nand the mba should review the elt plan before the sprint";

async function previewRaw(page: Page) {
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill(RAW);
  await page.getByRole("button", { name: "Nghe thử", exact: true }).click();
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("um so we need business uit sign off today");
}

test("gemma mode cleans, splits and translates the preview, and the raw lines can be restored", async ({ page }) => {
  await stubBrowser(page);
  const state: RefineState & { items: unknown[] } = {
    calls: [], status: 200,
    items: [
      { en: "We need business UAT sign-off today.", vi: "Hôm nay cần duyệt UAT với bộ phận kinh doanh." },
      { en: "The BA should review the ELT plan before the sprint.", vi: "BA nên xem kế hoạch ELT trước sprint." },
    ],
  };
  await fakeRefineWorker(page, state);
  await previewRaw(page);

  // default mode is no-AI: no refine button, and the persisted choice survives the switch
  await expect(page.getByRole("button", { name: "Chuẩn hóa & Dịch lại" })).toHaveCount(0);
  await page.getByRole("radio", { name: "Cloudflare Gemma" }).click();
  await expect(page.getByLabel("Lọc từ đệm (um, uh, you know)")).toBeChecked();

  await page.getByRole("button", { name: "Chuẩn hóa & Dịch lại" }).click();
  await expect(page.getByTestId("refine-note")).toContainText("Đã chuẩn hóa xong: 2 câu");
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("We need business UAT sign-off today.");
  await expect(page.getByLabel("Nghĩa tiếng Việt 1", { exact: true })).toHaveValue("Hôm nay cần duyệt UAT với bộ phận kinh doanh.");
  await expect(page.getByLabel("Câu tiếng Anh 2", { exact: true })).toHaveValue("The BA should review the ELT plan before the sprint.");

  expect(state.calls).toHaveLength(1);
  expect(state.calls[0].transcript).toContain("business uit");
  expect(state.calls[0].stripFillers).toBe(true);
  expect(state.calls[0].langs).toEqual({ practice: "en", meaning: "vi", reason: "vi" });

  await page.getByRole("button", { name: "Khôi phục bản chép thô" }).click();
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("um so we need business uit sign off today");
  await expect(page.getByLabel("Nghĩa tiếng Việt 1", { exact: true })).toHaveValue("");
});

test("when gemma fails, the no-AI preview stays untouched and the note names the fallback", async ({ page }) => {
  await stubBrowser(page);
  const state: RefineState & { items: unknown[] } = { calls: [], status: 502, items: [] };
  await fakeRefineWorker(page, state);
  await previewRaw(page);
  await page.getByRole("radio", { name: "Cloudflare Gemma" }).click();

  await page.getByRole("button", { name: "Chuẩn hóa & Dịch lại" }).click();
  await expect(page.getByTestId("refine-note")).toContainText("giữ bản không AI");
  await expect(page.getByTestId("refine-note")).toContainText("chưa chuẩn hóa được");
  await expect(page.getByLabel("Câu tiếng Anh 1", { exact: true })).toHaveValue("um so we need business uit sign off today");
  await expect(page.getByRole("button", { name: "Khôi phục bản chép thô" })).toHaveCount(0);
});

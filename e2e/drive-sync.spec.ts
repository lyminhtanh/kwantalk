import { expect, Page, test } from "@playwright/test";

type FakeFile = { id: string; name: string; mimeType: string; parents: string[]; content: Buffer; modifiedTime: string };

const files = new Map<string, FakeFile>();
let sequence = 0;

function makeFile(name: string, mimeType: string, parents: string[], content: Buffer): FakeFile {
  const file: FakeFile = { id: `file-${++sequence}`, name, mimeType, parents, content, modifiedTime: new Date().toISOString() };
  files.set(file.id, file);
  return file;
}

const publicFile = (file: FakeFile) => ({ id: file.id, name: file.name, mimeType: file.mimeType, size: String(file.content.length), modifiedTime: file.modifiedTime });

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
  await page.route("https://accounts.google.com/gsi/client", (route) => route.fulfill({
    contentType: "application/javascript",
    body: "window.google = { accounts: { oauth2: { initTokenClient: (config) => ({ requestAccessToken: () => setTimeout(() => config.callback({ access_token: 'fake-token', expires_in: 3600 }), 0) }) } } };",
  }));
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
  await page.getByRole("button", { name: "Hỏi" }).click();
  return page.getByTestId("drive-card");
}

test("a bare sync message asks which route", async ({ page }) => {
  files.clear();
  await stubSpeech(page);
  await installFakeGoogle(page);
  await page.goto("/");
  const card = await askAssistant(page, "đồng bộ");
  await expect(card.getByRole("button", { name: /Google Drive/ })).toBeVisible();
  await card.getByRole("button", { name: /Cloudflare của tôi/ }).click();
  await expect(card.getByText(/Vào Cài đặt, bật Đồng bộ/)).toBeVisible();
});

test("the assistant turns on Google Drive sync and uploads revision files", async ({ page }) => {
  files.clear();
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

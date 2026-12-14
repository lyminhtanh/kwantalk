import { expect, Page, test } from "@playwright/test";

/** Mock SpeechRecognition (standard start() arity 0) + fake mic track + MediaRecorder stub (ADR 0142). */
async function stubRecognition(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    class FakeRecognition {
      lang = ""; continuous = false; interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() { setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "Hello from mock recognition." } }] }), 10); }
      stop() { setTimeout(() => this.onend?.(), 0); }
      abort() {}
    }
    (FakeRecognition as unknown as { available: () => Promise<string> }).available = async () => "unavailable";
    Object.defineProperty(window, "SpeechRecognition", { value: FakeRecognition, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "Translator", { value: undefined, configurable: true });
    // A real (silent) track from an AudioContext so MediaRecorder/MediaStream accept it.
    const ctx = new AudioContext();
    const destination = ctx.createMediaStreamDestination();
    const fakeTrack = destination.stream.getAudioTracks()[0];
    const fakeStream = { getAudioTracks: () => [fakeTrack], getVideoTracks: () => [] };
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: async () => fakeStream, getDisplayMedia: async () => fakeStream },
      configurable: true,
    });
    class FakeRecorder {
      state = "inactive"; mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor() {}
      static isTypeSupported() { return false; }
      start() { this.state = "recording"; this.ondataavailable?.({ data: new Blob(["x"]) }); }
      stop() { this.state = "inactive"; setTimeout(() => this.onstop?.(), 0); }
    }
    Object.defineProperty(window, "MediaRecorder", { value: FakeRecorder, configurable: true, writable: true });
    // trackFromFile: real <audio> over the uploaded wav, but AudioContext graph stubbed to a fake stream.
    const origAudio = window.Audio;
    w.__origAudio = origAudio;
  });
}

async function acceptConsent(page: Page) {
  const box = page.locator('input[type="checkbox"]').first();
  if (await box.isVisible().catch(() => false)) await box.check();
}

test("microphone recording with mock recognition creates a sentence", async ({ page }) => {
  await stubRecognition(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Ghi âm bằng micro" }).click();
  await acceptConsent(page);
  await page.getByRole("button", { name: "Ghi âm bằng micro" }).click();
  await expect(page.getByTestId("live-item").first()).toContainText("Hello from mock recognition.", { timeout: 10000 });
  await page.getByRole("button", { name: /^Dừng/ }).click();
  // draft/preview appears after finish on the same screen
  await expect(page.getByText("Hello from mock recognition.").first()).toBeVisible({ timeout: 10000 });
});

test("audio file upload with mock recognition creates a sentence", async ({ page }) => {
  await stubRecognition(page);
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Tải âm thanh" }).click();
  // Import-clarity flow: consent appears only after a file is picked.
  // 2s silent wav (16kHz 16-bit mono) so recognition emits before the file ends
  const sampleRate = 16000, seconds = 2, dataSize = sampleRate * seconds * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + dataSize, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(dataSize, 40);
  await page.getByTestId("audio-file").setInputFiles({ name: "lesson.wav", mimeType: "audio/wav", buffer: wav });
  await acceptConsent(page);
  await page.getByTestId("audio-file-start").click();
  await expect(page.getByTestId("live-item").first()).toContainText("Hello from mock recognition.", { timeout: 15000 });
});

import { expect, Page } from "@playwright/test";

export async function stubSpeech(page: Page) {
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

// Like stubSpeech, but the utterance is held open until the test ends it, so the
// listening phase (model sentence still "playing") can be asserted on screen.
export async function stubHeldSpeech(page: Page) {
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
    w.__hasPendingUtterance = () => pending !== null;
    w.__endPendingUtterance = () => {
      const utterance = pending;
      if (!utterance) return false;
      pending = null;
      utterance.onend?.();
      return true;
    };
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) { pending = u; },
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

export async function endNextUtterance(page: Page) {
  await expect.poll(async () => page.evaluate(() => (window as unknown as Record<string, () => boolean>).__hasPendingUtterance?.() ?? false), { timeout: 15_000 }).toBe(true);
  await page.evaluate(() => { (window as unknown as Record<string, () => boolean>).__endPendingUtterance?.(); });
}


// Like stubSpeech, but utterance number `failFrom` (1-based) onwards fires
// onerror instead of onend, simulating a mid-playback speech failure on a
// browser that DOES support speechSynthesis (e.g. mobile Chrome dropping it).
export async function stubFailingSpeech(page: Page, failFrom: number) {
  await page.addInitScript((from) => {
    const w = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true, writable: true });
    class Utter {
      text: string; lang = ""; voice: { voiceURI: string } | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    w.SpeechSynthesisUtterance = Utter;
    let count = 0;
    let pending: Utter | null = null;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(u: Utter) {
          count += 1;
          pending = u;
          const shouldFail = count >= from;
          setTimeout(() => {
            if (pending !== u) return;
            pending = null;
            if (shouldFail) u.onerror?.(); else u.onend?.();
          }, 20);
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
  }, failFrom);
}

// A SpeechRecognition that "hears" one fixed phrase shortly after start(), for guide voice-input tests.
export async function stubRecognition(page: Page, transcript: string) {
  await page.addInitScript((text) => {
    const w = window as unknown as Record<string, unknown>;
    class Rec {
      lang = ""; continuous = false; interimResults = false; processLocally?: boolean;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      private stopped = false; private timer = 0;
      start() {
        this.timer = window.setTimeout(() => {
          if (this.stopped) return;
          this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
        }, 30);
      }
      stop() { this.stopped = true; window.clearTimeout(this.timer); this.onend?.(); }
      abort() { this.stop(); }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Rec, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: Rec, configurable: true });
    void w;
  }, transcript);
}

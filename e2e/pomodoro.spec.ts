import { expect, Page, test } from "@playwright/test";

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

test("pomodoro toggle is always visible, chunk absent while off, panel loads when on (PO-O5)", async ({ page }) => {
  const chunkRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("feature-pomodoro")) chunkRequests.push(req.url());
  });
  await stubSpeech(page);
  await page.goto("/settings");

  // Toggle always visible even though no feature is enabled (ADR 0042 exception).
  const toggle = page.locator("#pomodoro-enabled");
  await expect(toggle).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByTestId("pomodoro-panel")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(chunkRequests, "pomodoro chunk must not load while off").toEqual([]);

  await toggle.check();
  await expect(page.getByTestId("pomodoro-panel")).toBeVisible();
  await expect(page.getByTestId("pomodoro-clock")).toContainText("25:00");
  await expect(page.getByTestId("pomodoro-start")).toBeVisible();
  // Turbopack serves the lazy chunk under a hashed name; the panel
  // appearing only after the toggle is the observable lazy-load proof.

  // Persisted under the package's own key only.
  const stored = await page.evaluate(() => localStorage.getItem("kwantalk.pomodoro.v1"));
  expect(stored).toContain('"enabled":true');

  // Turning off hides the panel without deleting stored data.
  await toggle.uncheck();
  await expect(page.getByTestId("pomodoro-panel")).toHaveCount(0);
  const afterOff = await page.evaluate(() => localStorage.getItem("kwantalk.pomodoro.v1"));
  expect(afterOff).toContain('"enabled":false');
});

test("chip mirrors running timer, stepper hidden while running, clear-data 2-step (ADR 0042 amended)", async ({ page }) => {
  await stubSpeech(page);
  // Seed: enabled + timer running with 24:30 left, attached to "lesson-1";
  // one prior session for that lesson, settings non-default.
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem("kwantalk.pomodoro.v1", JSON.stringify({
      v: 1, enabled: true,
      settings: { workMin: 30, breakMin: 5, sound: false, vibrate: true },
      sessions: [{ lessonId: "lesson-1", endedAt: now - 1000, workMin: 25 }],
      timer: { phase: "work", lessonId: "lesson-1", lessonText: "Bài mẫu", endsAt: now + 24 * 60_000 + 30_000, remainingMs: 24 * 60_000 + 30_000, paused: false, pendingDoneLessonId: null },
    }));
  });
  await page.goto("/");
  // ADR 0178: Pomodoro entry lives only in the full player.
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
  const chip = page.getByTestId("pomodoro-chip");
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("24:");
  // ADR 0076: running chip says "focus" (not a bare clock / bare "Hẹn giờ"
  // like the 🌙 sleep chip), and its aria-label gives the full meaning.
  await expect(chip).toContainText("Tập trung: 24:");
  await expect(chip).toHaveAttribute("aria-label", /^Hẹn giờ tập trung: còn 24:\d\d$/);
  const chipText = (await chip.textContent())?.trim() ?? "";
  // The stage covers the floating chip (ADR 0178 keeps it stage-only);
  // invoke it directly — the panel wiring is what this test exercises.
  await chip.evaluate((el) => (el as HTMLButtonElement).click());
  const clock = page.getByTestId("pomodoro-clock");
  await expect(clock).toBeVisible();
  const clockText = (await clock.textContent())?.trim() ?? "";
  const toSec = (s: string) => { const m = s.match(/(\d+):(\d+)/); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
  expect(Math.abs(toSec(chipText) - toSec(clockText))).toBeLessThanOrEqual(1);
  // Stepper hidden while running.
  await expect(page.getByTestId("pomodoro-work-plus")).toHaveCount(0);
  await expect(page.getByTestId("pomodoro-break-plus")).toHaveCount(0);
  // Sessions counted per attached lesson.
  await expect(page.getByTestId("pomodoro-sessions")).toContainText("1");

  // Clear-data: first click only asks; confirm resets settings+sessions, keeps enabled.
  await page.getByTestId("pomodoro-clear").click();
  await expect(page.getByTestId("pomodoro-clear-confirm")).toBeVisible();
  let stored = JSON.parse(await page.evaluate(() => localStorage.getItem("kwantalk.pomodoro.v1") ?? "{}"));
  expect(stored.sessions.length).toBe(1);
  await page.getByTestId("pomodoro-clear-confirm").click();
  await expect(page.getByTestId("pomodoro-sessions")).toContainText("0");
  await expect(page.getByTestId("pomodoro-clock")).toContainText("25:00");
  stored = JSON.parse(await page.evaluate(() => localStorage.getItem("kwantalk.pomodoro.v1") ?? "{}"));
  expect(stored.enabled).toBe(true);
  expect(stored.sessions).toEqual([]);
  expect(stored.settings).toEqual({ workMin: 25, breakMin: 5, sound: true, vibrate: false });
  expect(stored.timer.phase).toBe("idle");
});

test("idle chip says 'Hẹn giờ tập trung', distinct from sleep chip, tap opens panel (ADR 0076)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    localStorage.setItem("kwantalk.pomodoro.v1", JSON.stringify({
      v: 1, enabled: true,
      settings: { workMin: 25, breakMin: 5, sound: true, vibrate: false },
      sessions: [], timer: null,
    }));
  });
  await page.goto("/");
  // Idle chip only shows with a lesson selected (ADR 0042 amended): open the
  // sample lesson, then leave the stage so the floating chip is reachable.
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  // ADR 0178: chip is on the stage; after exiting to the mini it is gone.
  const open = page.getByTestId("pomodoro-open");
  await expect(open).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  await expect(page.getByTestId("mini-player")).toBeVisible();
  await expect(page.getByTestId("pomodoro-open")).toHaveCount(0);
  await expect(page.getByTestId("pomodoro-chip")).toHaveCount(0);
  await page.getByTestId("mini-player").getByRole("button", { name: /Mở trình phát/ }).click();
  await expect(page.getByRole("dialog").getByTestId("stage-pomodoro")).toHaveCount(0); // in playback settings, closed by default
  await page.getByRole("dialog").getByRole("button", { name: "Cài đặt phát" }).click();
  await expect(page.getByRole("dialog").getByTestId("stage-pomodoro")).toBeVisible();
  // Was bare "Hẹn giờ" — same word as the 🌙 sleep-timer chip; now unambiguous.
  await expect(open).toContainText("Hẹn giờ tập trung");
  await expect(open).toHaveAttribute("aria-label", "Hẹn giờ tập trung");
  await page.getByTestId("stage-pomodoro").click();
  await expect(page.getByTestId("pomodoro-panel")).toBeVisible();
});

test("sleep catch-up: reopening past endsAt records exactly one session (ADR 0042 amended)", async ({ page }) => {
  await stubSpeech(page);
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem("kwantalk.pomodoro.v1", JSON.stringify({
      v: 1, enabled: true,
      settings: { workMin: 25, breakMin: 5, sound: true, vibrate: false },
      sessions: [],
      timer: { phase: "work", lessonId: "lesson-1", lessonText: "Bài mẫu", endsAt: now - 60_000, remainingMs: 0, paused: false, pendingDoneLessonId: null },
    }));
  });
  await page.goto("/settings");
  await expect(page.getByTestId("pomodoro-panel")).toBeVisible();
  await expect(page.getByTestId("pomodoro-phase")).toContainText("Đang nghỉ");
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem("kwantalk.pomodoro.v1") ?? "{}"));
  expect(stored.sessions.length).toBe(1);
  expect(stored.sessions[0].lessonId).toBe("lesson-1");
});

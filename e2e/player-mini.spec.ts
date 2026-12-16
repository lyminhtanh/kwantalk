import { expect, test } from "@playwright/test";
import { endNextUtterance, stubFailingSpeech, stubHeldSpeech, stubSpeech } from "./fixtures/speech";

test("playback failure mid-run: neutral notice, never claims speech is unsupported (ADR 0066)", async ({ page }) => {
  await stubFailingSpeech(page, 2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const toast = page.locator(".toast");
  await expect(toast).toContainText("Không phát được câu này", { timeout: 15_000 });
  await expect(toast).not.toContainText("hỗ trợ");
  await expect(toast).not.toContainText("Không đọc được giọng nói");
});

test("mini-player: exactly one row — thumbnail, title, play/pause, repeat only (ADR 0178)", async ({ page }) => {
  await stubSpeech(page);
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto("/");
    await page.getByTestId("sample-lesson").locator("button.play-fab").click();
    const stage = page.getByRole("dialog");
    await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
    await stage.getByRole("button", { name: "Thoát" }).click();
    const mini = page.getByTestId("mini-player");
    await expect(mini).toBeVisible();
    // One line only: every button shares one top edge; height bound = one touch row.
    const tops = new Set<number>();
    for (const btn of await mini.getByRole("button").all()) {
      const b = (await btn.boundingBox())!;
      tops.add(Math.round(b.y));
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w);
    }
    expect(tops.size, `mini rows at ${w}px: ${[...tops]}`).toBe(1);
    const miniBox = (await mini.boundingBox())!;
    expect(miniBox.height).toBeLessThanOrEqual(80); // one touch row (48) + bar padding/border
    // Exactly: open (thumbnail+title), play/pause, repeat.
    await expect(mini.getByRole("button")).toHaveCount(3);
    await expect(mini.locator(".cover")).toBeVisible();
    // ADR 0178 refined vs owner reference: subtitle shows current sentence;
    // right end order is repeat icon, then play/pause last.
    await expect(mini).toContainText("1/4");
    const loopBox = (await mini.getByTestId("mini-loop-sentence").boundingBox())!;
    const playBox = (await mini.getByRole("button", { name: /nhanh/ }).boundingBox())!;
    expect(loopBox.x).toBeLessThan(playBox.x);
    expect(loopBox.x).toBeGreaterThan(miniBox.x + miniBox.width / 2);
    // Nothing else: no prev/next/replay/rate/sleep/close/Pomodoro chips.
    for (const id of ["mini-prev", "mini-next", "mini-replay-sentence", "mini-rate", "mini-sleep", "mini-close", "mini-rate-hint"]) {
      await expect(mini.getByTestId(id)).toHaveCount(0);
    }
    await expect(mini.getByTestId("pomodoro-open")).toHaveCount(0);
    await expect(mini.getByTestId("pomodoro-chip")).toHaveCount(0);
    await expect(page.getByTestId("pomodoro-open")).toHaveCount(0);
    // Repeat starts off, toggles from the mini via its scope picker.
    const loop = mini.getByTestId("mini-loop-sentence");
    await expect(loop).toHaveAttribute("aria-pressed", "false");
    await expect(loop).toHaveAttribute("title", /Lặp lại/);
    await loop.click();
    await expect(page.getByTestId("mini-repeat-scope-picker")).toBeVisible();
    await page.getByTestId("mini-repeat-scope-sentence").click();
    await expect(loop).toHaveAttribute("aria-pressed", "true");
    await expect(loop).toHaveAttribute("title", /Đang lặp/);
    await loop.click();
    await page.getByTestId("mini-repeat-scope-stop").click();
    await expect(loop).toHaveAttribute("aria-pressed", "false");
    // Full player still carries rate + Pomodoro in playback settings.
    await mini.click({ position: { x: 5, y: 5 } });
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole("button", { name: "Cài đặt phát" }).click();
    await expect(dialog.getByTestId("stage-pause-stepper")).toBeVisible();
    await page.reload();
  }
});

// ADR 0089: the mini prev/next buttons (present since ADR 0050) get stable
// testids mirroring stage-prev/stage-next and a locked last-sentence edge:
// next disables on the final sentence exactly like the stage, prev steps back.
test("mini-player: no prev/next stepping (ADR 0178); seek slider still jumps", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await expect(mini.getByTestId("mini-prev")).toHaveCount(0);
  await expect(mini.getByTestId("mini-next")).toHaveCount(0);
  const seek = mini.getByTestId("mini-seek");
  await expect(seek).toHaveValue("1");
  await seek.focus();
  await page.keyboard.press("End");
  await expect(seek).toHaveValue("4");
});

test("mini-player: tapping the body reopens the full player; buttons keep their actions (ADR 0178)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  // Play button acts without opening the stage.
  await mini.getByRole("button", { name: "Phát nhanh" }).click();
  await expect(mini.getByRole("button", { name: "Tạm dừng nhanh" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Body tap (away from buttons) opens the full player.
  const box = (await mini.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
});

test("bottom-nav tap during playback collapses stage to one-line mini; body tap reopens (ADR 0182)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  // Nav is tappable above the stage; tapping Thư viện collapses to the mini
  // (playback not stopped) and navigates.
  await page.getByTestId("main-nav").getByRole("link", { name: "Thư viện" }).click();
  await expect(page).toHaveURL(/\/my-lessons/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  const tops = new Set<number>();
  for (const btn of await mini.getByRole("button").all()) tops.add(Math.round((await btn.boundingBox())!.y));
  expect(tops.size, "mini must be one line").toBe(1);
  // Still playing (pause affordance), then body tap reopens the stage.
  await expect(mini.getByRole("button", { name: "Tạm dừng nhanh" })).toBeVisible({ timeout: 15_000 });
  const box = (await mini.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
});

test("sentence seek: dragging the mini and stage sliders lands on that sentence (ADR 0049)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  const stageSeek = stage.getByTestId("stage-seek");
  await expect(stageSeek).toBeVisible();
  const stageBox = (await stageSeek.boundingBox())!;
  await page.mouse.move(stageBox.x + stageBox.width * 0.1, stageBox.y + stageBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(stageBox.x + stageBox.width * 0.75, stageBox.y + stageBox.height / 2);
  await page.mouse.up();
  await expect(stage.getByRole("heading", { name: "câu 3/4" })).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  const miniSeek = mini.getByTestId("mini-seek");
  await miniSeek.focus();
  await page.keyboard.press("End");
  await expect(miniSeek).toHaveValue("4"); // ADR 0178: no counter text row in the mini
  const tabbar = page.locator(".tabbar");
  const [miniBox, tabBox] = await Promise.all([mini.boundingBox(), tabbar.boundingBox()]);
  expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(tabBox!.y + 1);
});

test("save-bar clears the wrapped mini at 390px while composing during playback (ADR 0072)", async ({ page }) => {
  await stubHeldSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  // In-app navigation keeps the playing lesson (and its mini) alive.
  await page.getByRole("link", { name: /Thêm bài/ }).first().click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Câu cần học").fill("One line to save while listening.");
  await page.getByTestId("import-parse-btn").click();
  const saveBar = page.locator(".save-bar.above-mini");
  await expect(saveBar).toBeVisible({ timeout: 15_000 });
  await expect(mini).toBeVisible();
  const [saveBox, miniBox] = await Promise.all([saveBar.boundingBox(), mini.boundingBox()]);
  // save-bar bottom edge sits at or above the mini's top edge: no overlap.
  expect(saveBox!.y + saveBox!.height).toBeLessThanOrEqual(miniBox!.y + 1);
});

test("toast lifts above the wrapped mini at 390px once the stage closes (ADR 0072)", async ({ page }) => {
  await stubFailingSpeech(page, 2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const toast = page.locator(".toast");
  await expect(toast).toContainText("Không phát được câu này", { timeout: 15_000 });
  const stage = page.getByRole("dialog");
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await expect(toast).toHaveClass(/above-mini/);
  const [toastBox, miniBox] = await Promise.all([toast.boundingBox(), mini.boundingBox()]);
  expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(miniBox!.y + 1);
});

test("stage transport: prev/next flank play while stopped and show while playing; pause steppers adjust the preset (ADR 0050)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  // While playing, the transport sits under the body: prev/next + pause
  // (pause-length steppers moved to the settings panel, ADR 0115).
  const transport = stage.getByTestId("player-transport");
  await expect(transport.getByTestId("stage-prev")).toBeVisible();
  await expect(transport.getByTestId("stage-next")).toBeVisible();
  await expect(transport.getByTestId("pause-inc")).toHaveCount(0); // ADR 0115: Khoảng nói stepper lives in Cài đặt phát now
  // ADR 0067: tap on the stage speed chip opens the direct picker (no blind
  // cycle anymore); picking a level applies immediately and closes.
  await expect(transport.getByTestId("stage-rate")).toBeVisible();
  await expect(transport.getByTestId("stage-rate")).toHaveText("1× · Vừa");
  await transport.getByTestId("stage-rate").click();
  await expect(stage.getByTestId("stage-rate-picker")).toBeVisible();
  await expect(transport.getByTestId("stage-rate")).toHaveText("1× · Vừa"); // opening alone must not cycle
  await stage.getByTestId("stage-rate-option-1.25").click();
  await expect(stage.getByTestId("stage-rate-picker")).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("1.25× · Nhanh");
  await transport.getByTestId("stage-rate").click();
  await stage.getByTestId("stage-rate-option-0.75").click();
  await expect(transport.getByTestId("stage-rate")).toHaveText("0.75× · Chậm");
  await transport.getByTestId("stage-rate").click();
  await stage.getByTestId("stage-rate-option-1").click();
  await expect(transport.getByTestId("stage-rate")).toHaveText("1× · Vừa");
  // ADR 0070: holding the stage chip 600ms must NOT open the picker (slow
  // hands); only release (click) opens it. Picking applies + closes, Esc/outside close.
  { const b=(await transport.getByTestId("stage-rate").boundingBox())!; await page.mouse.move(b.x+b.width/2,b.y+b.height/2); await page.mouse.down(); await page.waitForTimeout(600); await expect(stage.getByTestId("stage-rate-picker")).toHaveCount(0); await page.mouse.up(); }
  await expect(stage.getByTestId("stage-rate-picker")).toBeVisible();
  const picker = stage.getByTestId("stage-rate-picker");
  await expect(picker).toBeVisible();
  await expect(stage.getByTestId("stage-rate-option-0.75")).toHaveText("0.75× (Chậm)");
  await expect(stage.getByTestId("stage-rate-option-1")).toHaveAttribute("aria-pressed", "true");
  await expect(stage.getByTestId("stage-rate-option-1.25")).toBeVisible();
  for (const opt of ["stage-rate-option-0.75", "stage-rate-option-1", "stage-rate-option-1.25"]) {
    const box = await stage.getByTestId(opt).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
  }
  await stage.getByTestId("stage-rate-option-0.75").click();
  await expect(picker).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("0.75× · Chậm");
  await transport.getByTestId("stage-rate").click();
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("0.75× · Chậm");
  await transport.getByTestId("stage-rate").click();
  await expect(picker).toBeVisible();
  await stage.getByTestId("stage-rate-backdrop").click({ position: { x: 5, y: 5 } });
  await expect(picker).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("0.75× · Chậm");
  await transport.getByTestId("stage-rate").click();
  await expect(stage.getByTestId("stage-rate-picker")).toBeVisible(); // ADR 0067: tap opens, does not cycle
  await stage.getByTestId("stage-rate-option-1").click();
  await expect(transport.getByTestId("stage-rate")).toHaveText("1× · Vừa");
  for (const btn of await transport.getByRole("button").all()) {
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
  }
  // ADR 0052: one-touch replay of the current sentence sits on the transport;
  // clicking it replays without leaving câu 1/4.
  await expect(transport.getByTestId("stage-replay-sentence")).toBeVisible();
  await expect(transport.getByRole("button", { name: "Nghe lại câu này" })).toBeVisible();
  await transport.getByTestId("stage-replay-sentence").click();
  await expect(stage.getByRole("heading", { name: "câu 1/4" })).toBeVisible();
  await transport.getByTestId("stage-next").click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  // Reopened stopped, prev/next flank the play FAB and move the stored index.
  const mini = page.getByTestId("mini-player");
  await mini.getByRole("button", { name: /Mở trình phát/ }).click();
  const stopped = page.getByRole("dialog");
  const row = stopped.getByTestId("player-transport");
  await expect(row.getByTestId("stage-replay-sentence")).toBeVisible();
  await expect(row.getByTestId("stage-prev")).toBeVisible();
  await expect(row.locator("button.play-fab")).toBeVisible();
  await row.getByTestId("stage-next").click();
  await expect(stopped.getByRole("heading", { name: "câu 3/4" })).toBeVisible();
  await row.getByTestId("stage-prev").click();
  await expect(stopped.getByRole("heading", { name: "câu 2/4" })).toBeVisible();
  // Pause stepper writes the same preset as the settings sheet control.
  // ADR 0115: the stepper now lives inside Cài đặt phát (one transport row).
  await stopped.getByRole("button", { name: "Cài đặt phát" }).click();
  await stopped.getByTestId("pause-dec").click();
  await expect(stopped.getByTestId("stage-pause-stepper")).toContainText("Ngắn");
  await stopped.getByTestId("pause-inc").click();
  await expect(stopped.getByTestId("stage-pause-stepper")).toContainText("Vừa");
  await expect(stopped.getByTestId("stage-pause-stepper")).toBeVisible(); // ADR 0115
});

test("reveal phase: prev/next stay beside replay and the speed chip, instead of the whole transport being replaced (ADR 0051)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  // Listen → speak pause expires → reveal (self-grade).
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  // Hold hint names the real gesture (ADR 0056): holding the sentence ~500ms
  // stops the grade countdown (holdGrade), then Ổn/Chưa ổn settles it.
  // ADR 0074: default desktop context has a fine (mouse) primary pointer.
  // ADR 0176: hold hint pill/line removed; keep-to-pause still works silently.
  await expect(stage.getByTestId("hold-hint")).toHaveCount(0);
  await expect(stage.getByTestId("hold-chip")).toHaveCount(0);
  const reveal = stage.getByTestId("reveal-transport");
  await expect(reveal.getByTestId("stage-prev")).toBeVisible();
  await expect(reveal.getByTestId("stage-next")).toBeVisible();
  await expect(reveal.getByRole("button", { name: /nghe lại/i })).toBeVisible();
  await expect(reveal.getByTestId("stage-replay-sentence")).toBeVisible();
  // ADR 0175 supersedes the ADR 0051 "speed chip beside replay during reveal":
  // secondary chips (speed/repeat/sleep) are hidden while the grade window is
  // active, and return after it ends (asserted below in the listen phase).
  await expect(reveal.getByTestId("stage-rate")).toHaveCount(0);
  await expect(reveal.getByTestId("stage-loop-sentence")).toHaveCount(0);
  await expect(reveal.getByTestId("stage-sleep")).toHaveCount(0);
  await expect(stage.getByTestId("player-transport")).toHaveCount(0);
  for (const btn of await reveal.getByRole("button").all()) {
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
  }
  await reveal.getByTestId("stage-next").click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
  // ADR 0175: grade window ended (next sentence) -> secondary chips are back.
  await expect(stage.getByTestId("stage-rate")).toBeVisible({ timeout: 10_000 });
  // ADR 0176: no hold chip on any reveal (removed); grade window still shows.
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(stage.getByTestId("hold-chip")).toHaveCount(0);
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(stage.getByRole("heading", { name: "câu 3/4" })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(stage.getByTestId("hold-chip")).toHaveCount(0);
});

test("keep-to-pause toggles both ways from the sentence body, no pause button (ADR 0176)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  // ADR 0176: the text pause/resume button is gone; holding the sentence
  // again toggles pause both ways. Frozen status stays one line.
  await expect(stage.getByTestId("grade-pause-toggle")).toHaveCount(0);
  await stage.getByTestId("hold-to-read").dispatchEvent("pointerdown");
  await page.waitForTimeout(700);
  await stage.getByTestId("hold-to-read").dispatchEvent("pointerup");
  await expect(stage.getByRole("img", { name: "Đã giữ lâu, không đếm nữa" })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("grade-held")).toHaveText("Đã giữ lâu, không đếm nữa");
  // Resume by holding the sentence body again.
  await stage.getByTestId("hold-to-read").dispatchEvent("pointerdown");
  await page.waitForTimeout(700);
  await stage.getByTestId("hold-to-read").dispatchEvent("pointerup");
  await expect(stage.getByTestId("grade-held")).toHaveCount(0, { timeout: 15_000 });
  await expect(stage.getByTestId("grade-countdown")).toBeVisible();
  // Ổn/Chưa ổn still settle the grade; manual tap overrides auto-grade.
  await stage.getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
});

test("grade window expiry auto-grades from the last attempt and advances (ADR 0171)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(stage.getByTestId("grade-countdown")).toBeVisible();
  await expect(stage.getByTestId("grade-seconds-left")).toContainText("Còn 10 giây");
  // Let the window expire without tapping: stubbed speech is silent, so the
  // auto-grade is Chưa ổn and playback advances to câu 2/4 (ADR 0171).
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 25_000 });
});

test("self-grade hold still pauses after the pause toggle (ADR 0171)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await stage.getByTestId("hold-to-read").dispatchEvent("pointerdown");
  await page.waitForTimeout(700);
  await stage.getByTestId("hold-to-read").dispatchEvent("pointerup");
  await expect(stage.getByRole("img", { name: "Đã giữ lâu, không đếm nữa" })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("grade-held")).toBeVisible(); // ADR 0111
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
});

test("auto-loop: labelled stage toggle beside replay, aria-pressed on/off, cleared by next sentence (ADR 0054/0057)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  // ADR 0099: no early hold hint before reveal (see assertion below).
  await expect(stage.getByTestId("hold-hint-early")).toHaveCount(0); // ADR 0099: no hold instruction before reveal
  const transport = stage.getByTestId("player-transport");
  const loop = transport.getByTestId("stage-loop-sentence");
  await expect(loop).toBeVisible();
  await expect(loop).toHaveAttribute("aria-pressed", "false");
  await expect(loop).toHaveAttribute("aria-label", "Tự lặp câu này");
  // ADR 0057: a short visible word sits beside the glyph so the control is
  // recognisable without relying on the loop icon alone; on-state swaps the word.
  await expect(loop).toContainText("Lặp lại: chọn câu này hay cả bài"); // ADR 0167: chip opens the scope menu
  const box = (await loop.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(box.width).toBeGreaterThanOrEqual(48);
  await loop.click();
  await expect(stage.getByTestId("stage-repeat-scope-picker")).toBeVisible();
  await expect(stage.getByTestId("stage-repeat-scope-sentence")).toBeVisible();
  await expect(stage.getByTestId("stage-repeat-scope-list")).toContainText("Lặp cả bài");
  await stage.getByTestId("stage-repeat-scope-sentence").click();
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await expect(loop).toContainText("Đang lặp"); // ADR 0115
  // Changing sentence turns the loop off (ADR 0054 stop condition).
  await transport.getByTestId("stage-next").click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("player-transport").getByTestId("stage-loop-sentence")).toHaveAttribute("aria-pressed", "false");
  await expect(stage.getByTestId("player-transport").getByTestId("stage-loop-sentence")).toContainText("Lặp lại: chọn câu này hay cả bài"); // ADR 0167
});

test("mini-player: icon-only repeat toggle fits one row at 360/390 with >=44px targets (ADR 0178)", async ({ page }) => {
  await stubSpeech(page);
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto("/");
    await page.getByTestId("sample-lesson").locator("button.play-fab").click();
    const stage = page.getByRole("dialog");
    await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
    await stage.getByRole("button", { name: "Thoát" }).click();
    const mini = page.getByTestId("mini-player");
    await expect(mini).toBeVisible();
    const loop = mini.getByTestId("mini-loop-sentence");
    await expect(loop).toBeVisible();
    await expect(loop).toHaveAttribute("aria-label", "Tự lặp câu này");
    await expect(loop).toHaveAttribute("aria-pressed", "false");
    await expect(loop).toHaveAttribute("title", /Lặp lại/);
    expect((await loop.textContent())?.trim()).toBe(""); // icon-only, no text chip
    for (const btn of await mini.getByRole("button").all()) {
      const b = (await btn.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w);
    }
    const [miniBox, tabBox] = await Promise.all([mini.boundingBox(), page.locator(".tabbar").boundingBox()]);
    expect(miniBox!.x).toBeGreaterThanOrEqual(0);
    expect(miniBox!.x + miniBox!.width).toBeLessThanOrEqual(w);
    expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(tabBox!.y + 1);
    await loop.click();
    await expect(page.getByTestId("mini-repeat-scope-picker")).toBeVisible();
    await page.getByTestId("mini-repeat-scope-sentence").click();
    await expect(loop).toHaveAttribute("aria-pressed", "true");
    await expect(loop).toHaveAttribute("title", /Đang lặp/);
    await page.reload();
  }
});

test("sleep timer: stage chip presets arm a visible cancelable status; settings copy stays; sentence-end stops at the boundary (ADR 0061/0062)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  // ADR 0062: the stage chip is the primary entry — visible preset label,
  // tap opens the picker, a choice applies immediately and closes.
  const chip = stage.getByTestId("stage-sleep");
  await expect(chip).toContainText("Hẹn giờ tắt: Tắt");
  const chipBox = (await chip.boundingBox())!;
  expect(chipBox.height).toBeGreaterThanOrEqual(48);
  await chip.click();
  await expect(stage.getByTestId("stage-sleep-picker")).toBeVisible();
  await stage.getByTestId("stage-sleep-option-10").click();
  await expect(stage.getByTestId("stage-sleep-picker")).toHaveCount(0);
  await expect(chip).toContainText("Hẹn giờ tắt: 10 phút");
  await expect(stage.getByTestId("sleep-status")).toContainText(/Hẹn giờ tắt: còn (9|10):\d\d/);
  await stage.getByTestId("sleep-cancel").click();
  await expect(stage.getByTestId("sleep-status")).toHaveCount(0);
  await expect(chip).toContainText("Hẹn giờ tắt: Tắt");
  // Esc closes an open picker without applying.
  await chip.click();
  await page.keyboard.press("Escape");
  await expect(stage.getByTestId("stage-sleep-picker")).toHaveCount(0);
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await mini.getByRole("button", { name: /Mở trình phát/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cài đặt phát" }).click();
  // Presets live in the settings sheet as a radiogroup.
  await expect(dialog.getByRole("radio", { name: "5 phút" })).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Cuối câu này" })).toBeVisible();
  await dialog.getByRole("radio", { name: "5 phút" }).click();
  await expect(dialog.getByTestId("sleep-status")).toContainText(/Hẹn giờ tắt: còn [45]:\d\d/);
  await dialog.getByTestId("stage-settings-close").click(); // ADR 0130: sheet covers the stage until closed
  const cancel = dialog.getByTestId("sleep-cancel");
  const box = (await cancel.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(box.width).toBeGreaterThanOrEqual(48);
  await cancel.click();
  await expect(dialog.getByTestId("sleep-status")).toHaveCount(0);
  // Sentence-end: arm it, play, and playback must stop after câu 1 without
  // advancing to câu 2 (never mid-sentence).
  await dialog.getByRole("button", { name: "Cài đặt phát" }).click();
  await dialog.getByRole("radio", { name: "Cuối câu này" }).click();
  await expect(dialog.getByTestId("sleep-status")).toContainText("dừng sau câu này");
  await dialog.getByTestId("stage-settings-close").click(); // ADR 0130: close the sheet before playing
  await dialog.locator("button.play-fab").click();
  await expect(dialog.getByRole("button", { name: "Cài đặt phát" })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("heading", { name: "câu 1/4" })).toBeVisible();
  await expect(dialog.getByTestId("sleep-status")).toHaveCount(0);
});

test("mini-player: no sleep chip — sleep lives on the stage only (ADR 0178)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await expect(mini.getByTestId("mini-sleep")).toHaveCount(0);
  await expect(mini.getByTestId("mini-sleep-picker")).toHaveCount(0);
  // The stage keeps its sleep chip (covered in the sleep test above).
  await mini.getByRole("button", { name: /Mở trình phát/ }).click();
  await expect(page.getByRole("dialog").getByTestId("stage-sleep")).toBeVisible({ timeout: 15_000 });
});

test("resume phase: stopping during the speaking pause persists playPhase=speak", async ({ page }) => {
  await stubHeldSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText(/Đang phát — Câu/, { exact: false })).toBeVisible({ timeout: 15_000 });
  await endNextUtterance(page);
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => page.evaluate(async () => {
    const store = await new Promise<unknown>((resolve) => {
      const req = indexedDB.open("kwankii-lessons", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => {
        const get = req.result.transaction("kv").objectStore("kv").get("store");
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => resolve(undefined);
      };
      req.onerror = () => resolve(undefined);
    });
    const raw = store !== undefined ? JSON.stringify(store) : (localStorage.getItem("pimsleur.custom-lessons.v1") ?? "");
    return raw.includes('"playPhase":"speak"');
  }), { timeout: 15_000 }).toBe(true);
});

test("mini-player: no speed chip — speed lives on the stage (ADR 0178)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await expect(mini.getByTestId("mini-rate")).toHaveCount(0);
  await expect(mini.getByTestId("mini-rate-picker")).toHaveCount(0);
  await expect(mini.getByTestId("mini-rate-hint")).toHaveCount(0);
  await mini.getByRole("button", { name: /Mở trình phát/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("stage-rate")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByTestId("stage-rate")).toHaveText("1× · Vừa");
});

test("reveal hold hint uses finger wording on a touch (coarse pointer) context (ADR 0074)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  // ADR 0176: no hold hint wording on any pointer type (hint removed).
  await expect(stage.getByTestId("hold-hint")).toHaveCount(0);
  await context.close();
});

test("ADR 0158: pausing keeps a self-grade for the current sentence; grading advances without restarting playback", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  await page.getByTestId("mini-player").getByRole("button", { name: /Mở trình phát/ }).click();
  const stopped = page.getByTestId("self-grade-stopped");
  await expect(stopped).toBeVisible();
  await expect(stopped.getByRole("button", { name: "Ổn", exact: true })).toHaveCSS("min-height", "52px");
  await stopped.getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "câu 2/4" })).toBeVisible();
  await expect(page.getByTestId("self-grade-stopped")).toHaveCount(0);
});

test("ADR 0158: playback settings sheet fits mobile viewports and scrolls internally to every control", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(viewport);
    await page.getByTestId("mini-player").getByRole("button", { name: /Mở trình phát/ }).click();
    await stage.getByTestId("stage-settings").click();
    const panel = stage.getByTestId("stage-settings-panel");
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
    await expect(stage.getByTestId("stage-settings-close")).toBeVisible();
    const panelHeight = await panel.evaluate((el) => el.clientHeight);
    const scrollHeight = await panel.evaluate((el) => el.scrollHeight);
    if (scrollHeight > panelHeight) {
      await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await expect(panel.getByRole("button").last()).toBeVisible();
    }
    await stage.getByTestId("stage-settings-close").click();
    await stage.getByRole("button", { name: "Thoát" }).click();
  }
});

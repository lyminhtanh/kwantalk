import { expect, test } from "@playwright/test";
import { endNextUtterance, stubFailingSpeech, stubHeldSpeech, stubSpeech } from "./fixtures/speech";

test("stage transport: visible words under glyphs, ≥44px targets (novice PO player labels)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("stage-prev")).toContainText("Trước");
  await expect(stage.getByTestId("stage-next")).toContainText("Tiếp");
  await expect(stage.getByTestId("stage-replay-sentence")).toContainText("Nghe lại");
  await expect(stage.getByRole("button", { name: "Tạm dừng nhanh" })).toContainText("Dừng");
  // Visible words are aria-hidden decoration; accessible names stay the full labels.
  await expect(stage.getByRole("button", { name: "Câu trước" })).toBeVisible();
  await expect(stage.getByRole("button", { name: "Câu sau" })).toBeVisible();
  await expect(stage.getByRole("button", { name: "Nghe lại câu này" })).toBeVisible();
  for (const id of ["stage-prev", "stage-next", "stage-replay-sentence"]) {
    const box = (await stage.getByTestId(id).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  // Stopped stage (reopened from the mini) swaps pause for the labelled play FAB.
  await stage.getByRole("button", { name: "Thoát" }).click();
  await page.getByTestId("mini-player").getByRole("button", { name: /Mở trình phát/ }).click();
  const stopped = page.getByRole("dialog");
  await expect(stopped.locator("button.play-fab")).toContainText("Phát");
});

test("playback failure mid-run: neutral notice, never claims speech is unsupported (ADR 0066)", async ({ page }) => {
  await stubFailingSpeech(page, 2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const toast = page.locator(".toast");
  await expect(toast).toContainText("Không phát được câu này.", { timeout: 15_000 });
  await expect(toast).not.toContainText("hỗ trợ");
  await expect(toast).not.toContainText("Không đọc được giọng nói");
});

test("mini-player: play/pause, prev/next, seek and speed only; pause steppers live on the stage (ADR 0050)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByRole("button", { name: "Hiện chữ" })).toHaveCount(0);
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  await expect(mini.getByTestId("mini-seek")).toHaveValue("1");
  await expect(mini.getByRole("button", { name: "Câu trước" })).toBeDisabled();
  await mini.getByRole("button", { name: "Câu sau" }).click();
  await expect(mini).toContainText("2/4");
  await expect(mini.getByTestId("mini-seek")).toHaveValue("2");
  await mini.getByRole("button", { name: "Câu trước" }).click();
  await expect(mini).toContainText("1/4");
  // ADR 0050 supersedes ADR 0049's "rate lives in settings": the mini follows
  // the media standard (play/pause + skip + speed); pause-length chips move to
  // the full stage. Speed is on the mini and cycles; pause chips are not.
  await expect(mini.getByTestId("mini-rate")).toBeVisible();
  // ADR 0061: mini speed names the action visibly ("Tốc độ: Vừa"); tap-cycle
  // stays (ADR 0059 fast path), and ADR 0063 adds hold-to-pick on the mini.
  await expect(mini.getByTestId("mini-rate")).toHaveText("Tốc độ: Vừa");
  await expect(mini.getByRole("button", { name: /khoảng nói/ })).toHaveCount(0);
  await expect(mini.getByRole("button")).toHaveCount(9); // open, prev, next, play/pause, replay sentence + labelled loop (ADR 0052/0057), sleep (ADR 0065), rate, close (ADR 0053)
  await expect(mini.getByTestId("mini-replay-sentence")).toBeVisible();
  await expect(mini.getByRole("button", { name: "Nghe lại câu này" })).toBeVisible();
  for (const btn of await mini.getByRole("button").all()) {
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
  }
  // opening the player exposes them in the settings sheet; the stage rate
  // chip (ADR 0051) is already visible on the transport, so scope by testid.
  await mini.getByRole("button", { name: /Mở trình phát/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("stage-rate")).toBeVisible();
  // ADR 0052: rate chip shows the plain word first (Vừa/Chậm/Nhanh), × value kept small behind it.
  await expect(dialog.getByTestId("stage-rate")).toHaveText("Tốc độ: Vừa · 1×");
  await dialog.getByRole("button", { name: "Cài đặt phát" }).click();
  await expect(dialog.getByTestId("stage-settings-panel")).toBeVisible(); // ADR 0130: sheet/popover surface
  await expect(dialog.getByTestId("stage-settings-panel")).toContainText("Thứ tự học");
  await expect(dialog.getByTestId("stage-settings-panel")).toContainText("ước tính");
  await expect(dialog.getByRole("button", { name: /Tốc độ/ })).toHaveCount(1); // ADR 0130/PO-DP1: speed only on transport
  await expect(dialog.getByTestId("stage-pause-stepper")).toBeVisible(); // ADR 0115: stepper lives in Cài đặt phát
});

// ADR 0089: the mini prev/next buttons (present since ADR 0050) get stable
// testids mirroring stage-prev/stage-next and a locked last-sentence edge:
// next disables on the final sentence exactly like the stage, prev steps back.
test("mini-player: prev/next step sentences by testid, disabled at both ends (ADR 0089)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  const prev = mini.getByTestId("mini-prev");
  const next = mini.getByTestId("mini-next");
  await expect(prev).toHaveAccessibleName("Câu trước");
  await expect(next).toHaveAccessibleName("Câu sau");
  for (const btn of [prev, next]) {
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
  }
  await expect(prev).toBeDisabled(); // first sentence
  await next.click();
  await expect(mini).toContainText("2/4");
  await prev.click();
  await expect(mini).toContainText("1/4");
  await expect(mini.getByTestId("mini-seek")).toHaveValue("1");
  // Walk to the last sentence: next must disable there, prev stays enabled.
  await next.click();
  await next.click();
  await next.click();
  await expect(mini).toContainText("4/4");
  await expect(mini.getByTestId("mini-seek")).toHaveValue("4");
  await expect(next).toBeDisabled();
  await expect(prev).toBeEnabled();
  // A disabled button cannot be activated; the sentence stays put.
  await next.click({ force: true }).catch(() => undefined);
  await expect(mini).toContainText("4/4");
  await prev.click();
  await expect(mini).toContainText("3/4");
  await expect(mini.getByTestId("mini-seek")).toHaveValue("3");
});

test("mini-player: close icon stops playback and hides the mini without opening the stage (ADR 0053)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  // Resume from the mini so playback is actually running when the close icon is tapped.
  await mini.getByRole("button", { name: "Phát nhanh" }).click();
  await expect(mini.getByRole("button", { name: "Tạm dừng nhanh" })).toBeVisible({ timeout: 15_000 });
  const close = mini.getByTestId("mini-close");
  await expect(close).toBeVisible();
  // ADR 0073: glyph replaced by shared SVG icon; locator by testid/aria, box 24px±1 at 390px.
  await expect(close.locator("svg")).toBeVisible();
  const iconBox = await close.locator("svg").boundingBox();
  expect(Math.abs(iconBox!.width - 24)).toBeLessThanOrEqual(1);
  expect(Math.abs(iconBox!.height - 24)).toBeLessThanOrEqual(1);
  await expect(mini.getByRole("button", { name: "Đóng trình phát nhỏ" })).toBeVisible();
  const box = await close.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  expect(box!.width).toBeGreaterThanOrEqual(48);
  await close.click();
  await expect(page.getByTestId("mini-player")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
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
  await expect(mini).toContainText("4/4");
  await expect(miniSeek).toHaveValue("4");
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
  await expect(toast).toContainText("Không phát được câu này.", { timeout: 15_000 });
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
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Vừa · 1×");
  await transport.getByTestId("stage-rate").click();
  await expect(stage.getByTestId("stage-rate-picker")).toBeVisible();
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Vừa · 1×"); // opening alone must not cycle
  await stage.getByTestId("stage-rate-option-1.25").click();
  await expect(stage.getByTestId("stage-rate-picker")).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Nhanh · 1.25×");
  await transport.getByTestId("stage-rate").click();
  await stage.getByTestId("stage-rate-option-0.75").click();
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Chậm · 0.75×");
  await transport.getByTestId("stage-rate").click();
  await stage.getByTestId("stage-rate-option-1").click();
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Vừa · 1×");
  // ADR 0070: holding the stage chip 600ms must NOT open the picker (slow
  // hands); only release (click) opens it. Picking applies + closes, Esc/outside close.
  { const b=(await transport.getByTestId("stage-rate").boundingBox())!; await page.mouse.move(b.x+b.width/2,b.y+b.height/2); await page.mouse.down(); await page.waitForTimeout(600); await expect(stage.getByTestId("stage-rate-picker")).toHaveCount(0); await page.mouse.up(); }
  await expect(stage.getByTestId("stage-rate-picker")).toBeVisible();
  const picker = stage.getByTestId("stage-rate-picker");
  await expect(picker).toBeVisible();
  await expect(stage.getByTestId("stage-rate-option-0.75")).toHaveText("Tốc độ: Chậm · 0.75×");
  await expect(stage.getByTestId("stage-rate-option-1")).toHaveAttribute("aria-pressed", "true");
  await expect(stage.getByTestId("stage-rate-option-1.25")).toBeVisible();
  for (const opt of ["stage-rate-option-0.75", "stage-rate-option-1", "stage-rate-option-1.25"]) {
    const box = await stage.getByTestId(opt).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
  }
  await stage.getByTestId("stage-rate-option-0.75").click();
  await expect(picker).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Chậm · 0.75×");
  await transport.getByTestId("stage-rate").click();
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Chậm · 0.75×");
  await transport.getByTestId("stage-rate").click();
  await expect(picker).toBeVisible();
  await stage.getByTestId("stage-rate-backdrop").click({ position: { x: 5, y: 5 } });
  await expect(picker).toHaveCount(0);
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Chậm · 0.75×");
  await transport.getByTestId("stage-rate").click();
  await expect(stage.getByTestId("stage-rate-picker")).toBeVisible(); // ADR 0067: tap opens, does not cycle
  await stage.getByTestId("stage-rate-option-1").click();
  await expect(transport.getByTestId("stage-rate")).toHaveText("Tốc độ: Vừa · 1×");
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
  await expect(stage.getByTestId("hold-hint")).toHaveText("Chạm “Tôi tự chấm” để tự chấm. Hoặc nhấn giữ chuột khoảng nửa giây."); // ADR 0099/#180: both ways named (tap + hold); ADR 0111 chip below
  await expect(stage.getByTestId("hold-chip")).toHaveText("Giữ ~½ giây"); // ADR 0111: hold affordance on the sentence, not hint-only
  const reveal = stage.getByTestId("reveal-transport");
  await expect(reveal.getByTestId("stage-prev")).toBeVisible();
  await expect(reveal.getByTestId("stage-next")).toBeVisible();
  await expect(reveal.getByRole("button", { name: /nghe lại/i })).toBeVisible();
  await expect(reveal.getByTestId("stage-replay-sentence")).toBeVisible();
  await expect(reveal.getByTestId("stage-rate")).toBeVisible();
  await expect(stage.getByTestId("player-transport")).toHaveCount(0);
  for (const btn of await reveal.getByRole("button").all()) {
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
  }
  await reveal.getByTestId("stage-next").click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
  // ADR 0127: the hold chip appears on EVERY sentence's reveal phase, not only the last.
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(stage.getByTestId("hold-chip")).toHaveText("Giữ ~½ giây");
  await stage.getByTestId("self-grade").getByRole("button", { name: "Ổn", exact: true }).click();
  await expect(stage.getByRole("heading", { name: "câu 3/4" })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(stage.getByTestId("hold-chip")).toHaveText("Giữ ~½ giây");
});

test("self-grade tap button: one tap beside replay enters held self-grade exactly like a successful hold (ADR 0086)", async ({ page }) => {
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  const tap = stage.getByTestId("self-grade-tap");
  await expect(tap).toHaveText("Tôi tự chấm");
  const box = (await tap.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(box.width).toBeGreaterThanOrEqual(48);
  // Sit beside the replay (play-again) button in the reveal transport.
  const revealBox = (await stage.getByTestId("reveal-transport").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(revealBox.y - 1);
  expect(box.y).toBeLessThan(revealBox.y + revealBox.height);
  await tap.click();
  // Same held state a successful 500ms hold produces: countdown ring paused.
  await expect(stage.getByRole("img", { name: "Đã giữ lâu, không đếm nữa" })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("grade-held")).toHaveText("Đã giữ lâu, không đếm nữa"); // ADR 0111: held state visible, not ring-aria only
  await expect(stage.getByTestId("hold-chip")).toHaveCount(0);
  await expect(stage.getByTestId("self-grade-tap")).toHaveCount(0);
  // Ổn/Chưa ổn still settle the grade from held mode.
  await stage.getByTestId("self-grade").getByRole("button", { name: "Chưa ổn", exact: true }).click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
});

test("self-grade hold still works after adding the tap button (ADR 0086)", async ({ page }) => {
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
  await expect(loop).toContainText("Tự lặp"); // ADR 0115: short visible word, full name in aria-label
  const box = (await loop.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(box.width).toBeGreaterThanOrEqual(48);
  await loop.click();
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await expect(loop).toContainText("Đang lặp"); // ADR 0115
  // Changing sentence turns the loop off (ADR 0054 stop condition).
  await transport.getByTestId("stage-next").click();
  await expect(stage.getByRole("heading", { name: "câu 2/4" })).toBeVisible({ timeout: 15_000 });
  await expect(stage.getByTestId("player-transport").getByTestId("stage-loop-sentence")).toHaveAttribute("aria-pressed", "false");
  await expect(stage.getByTestId("player-transport").getByTestId("stage-loop-sentence")).toContainText("Tự lặp"); // ADR 0115
});

test("mini-player: labelled loop toggle fits 390px with ≥48px targets and clears the tab bar (ADR 0057)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  const loop = mini.getByTestId("mini-loop-sentence");
  await expect(loop).toBeVisible();
  await expect(loop).toContainText("Tự lặp"); // ADR 0115: short visible word, full name in aria-label
  await expect(loop).toHaveAttribute("aria-label", "Tự lặp câu này");
  // The ADR 0057 gate: adding the labelled chip must not push any button
  // past the 390px viewport edge or shrink targets below the token floor.
  for (const btn of await mini.getByRole("button").all()) {
    const b = (await btn.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(48);
    expect(b.width).toBeGreaterThanOrEqual(48);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
  const [miniBox, tabBox] = await Promise.all([mini.boundingBox(), page.locator(".tabbar").boundingBox()]);
  expect(miniBox!.x).toBeGreaterThanOrEqual(0);
  expect(miniBox!.x + miniBox!.width).toBeLessThanOrEqual(390);
  expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(tabBox!.y + 1);
  await loop.click();
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await expect(loop).toContainText("Đang lặp"); // ADR 0115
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
  await expect(chip).toContainText("Hẹn giờ: Tắt");
  const chipBox = (await chip.boundingBox())!;
  expect(chipBox.height).toBeGreaterThanOrEqual(48);
  await chip.click();
  await expect(stage.getByTestId("stage-sleep-picker")).toBeVisible();
  await stage.getByTestId("stage-sleep-option-10").click();
  await expect(stage.getByTestId("stage-sleep-picker")).toHaveCount(0);
  await expect(chip).toContainText("Hẹn giờ: 10 phút");
  await expect(stage.getByTestId("sleep-status")).toContainText(/Hẹn giờ tắt: còn (9|10):\d\d/);
  await stage.getByTestId("sleep-cancel").click();
  await expect(stage.getByTestId("sleep-status")).toHaveCount(0);
  await expect(chip).toContainText("Hẹn giờ: Tắt");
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

test("mini sleep chip: same presets as the stage, applies immediately, Esc/outside closes, fits 390px (ADR 0065)", async ({ page }) => {
  await stubSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByText("Nói thành lời")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  // ADR 0065: the mini chip is the discoverable entry beside loop/speed,
  // naming the current preset in visible text on the token touch floor.
  const chip = mini.getByTestId("mini-sleep");
  await expect(chip).toContainText("Hẹn giờ: Tắt");
  const chipBox = (await chip.boundingBox())!;
  expect(chipBox.height).toBeGreaterThanOrEqual(48);
  expect(chipBox.width).toBeGreaterThanOrEqual(48);
  expect(chipBox.x).toBeGreaterThanOrEqual(0);
  expect(chipBox.x + chipBox.width).toBeLessThanOrEqual(390);
  await chip.click();
  const picker = mini.getByTestId("mini-sleep-picker");
  await expect(picker).toBeVisible();
  const pickerBox = (await picker.boundingBox())!;
  expect(pickerBox.x).toBeGreaterThanOrEqual(0);
  expect(pickerBox.x + pickerBox.width).toBeLessThanOrEqual(390);
  for (const opt of ["off", "5", "10", "20", "sentence-end"]) {
    const b = (await mini.getByTestId(`mini-sleep-option-${opt}`).boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(48);
  }
  await mini.getByTestId("mini-sleep-option-10").click();
  await expect(picker).toHaveCount(0);
  await expect(chip).toContainText("Hẹn giờ: 10 phút");
  // Esc closes without applying; an outside tap does the same.
  await chip.click();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(chip).toContainText("Hẹn giờ: 10 phút");
  await chip.click();
  await page.mouse.click(20, 120);
  await expect(picker).toHaveCount(0);
  await expect(chip).toContainText("Hẹn giờ: 10 phút");
  // The wrap still clears the tabbar at 390px.
  const [miniBox, tabBox] = await Promise.all([mini.boundingBox(), page.locator(".tabbar").boundingBox()]);
  expect(miniBox!.x + miniBox!.width).toBeLessThanOrEqual(390);
  expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(tabBox!.y + 1);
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

test("mini-player: tap opens the direct picker, holding 600ms does not auto-open; fits 390px clear of FAB/tabbar (ADR 0070)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
  const mini = page.getByTestId("mini-player");
  await expect(mini).toBeVisible();
  const rate = mini.getByTestId("mini-rate");
  await expect(rate).toHaveText("Tốc độ: Vừa");
  // ADR 0067: tap on the mini speed chip opens the picker directly (no blind
  // cycle); the session hint now says tap-to-pick and hides after first open.
  const hint = mini.getByTestId("mini-rate-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText("chạm để chọn tốc độ");
  await rate.click();
  await expect(mini.getByTestId("mini-rate-picker")).toBeVisible();
  // ADR 0078: the hint dismisses on this first tap-open itself (not on pick).
  await expect(hint).toHaveCount(0);
  await expect(rate).toHaveText("Tốc độ: Vừa"); // opening alone must not cycle
  await mini.getByTestId("mini-rate-option-1.25").click();
  await expect(rate).toHaveText("Tốc độ: Nhanh");
  await expect(hint).toHaveCount(0);
  // ADR 0070: holding 600ms must NOT auto-open; release (click) opens it.
  { const b=(await rate.boundingBox())!; await page.mouse.move(b.x+b.width/2,b.y+b.height/2); await page.mouse.down(); await page.waitForTimeout(600); await expect(mini.getByTestId("mini-rate-picker")).toHaveCount(0); await page.mouse.up(); }
  const picker = mini.getByTestId("mini-rate-picker");
  await expect(picker).toBeVisible();
  await expect(rate).toHaveText("Tốc độ: Nhanh"); // opening alone must not cycle
  await expect(mini.getByTestId("mini-rate-option-0.75")).toHaveText("Tốc độ: Chậm · 0.75×");
  await expect(mini.getByTestId("mini-rate-option-1")).toHaveText("Tốc độ: Vừa · 1×");
  await expect(mini.getByTestId("mini-rate-option-1.25")).toHaveAttribute("aria-pressed", "true");
  for (const opt of ["mini-rate-option-0.75", "mini-rate-option-1", "mini-rate-option-1.25"]) {
    const box = await mini.getByTestId(opt).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(48);
  }
  // 390px geometry: picker inside the viewport and clear of the guide FAB
  // and the tab bar (the FAB already clears the wrapped mini; the picker
  // opens upward from the chip, right-anchored so it cannot overflow).
  const pickerBox = await picker.boundingBox();
  expect(pickerBox).not.toBeNull();
  expect(pickerBox!.x).toBeGreaterThanOrEqual(0);
  expect(pickerBox!.x + pickerBox!.width).toBeLessThanOrEqual(391);
  const fabBox = await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).boundingBox();
  expect(fabBox).not.toBeNull();
  const overlaps = (a: NonNullable<typeof pickerBox>, b: NonNullable<typeof fabBox>) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlaps(pickerBox!, fabBox!)).toBe(false);
  const navBox = await page.getByRole("navigation", { name: "Điều hướng chính" }).boundingBox();
  expect(navBox).not.toBeNull();
  expect(pickerBox!.y + pickerBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
  // Direct pick applies immediately and closes.
  await mini.getByTestId("mini-rate-option-0.75").click();
  await expect(picker).toHaveCount(0);
  await expect(rate).toHaveText("Tốc độ: Chậm");
  // Esc closes without changing the rate.
  await rate.click();
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(rate).toHaveText("Tốc độ: Chậm");
  // Outside tap closes without changing the rate.
  await rate.click();
  await expect(picker).toBeVisible();
  await mini.getByTestId("mini-rate-backdrop").click({ position: { x: 5, y: 5 } });
  await expect(picker).toHaveCount(0);
  await expect(rate).toHaveText("Tốc độ: Chậm");
});

test("reveal hold hint uses finger wording on a touch (coarse pointer) context (ADR 0074)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await stubSpeech(page);
  await page.goto("/");
  await page.getByTestId("sample-lesson").locator("button.play-fab").click();
  const stage = page.getByRole("dialog");
  await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 30_000 });
  await expect(stage.getByTestId("hold-hint")).toHaveText("Chạm “Tôi tự chấm” để tự chấm. Hoặc giữ câu khoảng nửa giây."); // ADR 0099/#180: both ways named (tap + hold)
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

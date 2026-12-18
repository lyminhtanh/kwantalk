import { expect, test } from "@playwright/test";

test("guide tool flow creates a lesson from pasted text after confirmation, offline", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("tạo bài mới từ văn bản dán");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");

  const card = panel.getByTestId("tool-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-mode", "create");

  // Empty paste: stays in collect with an error, nothing written.
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card.getByRole("alert")).toContainText("Chưa có câu nào");

  await card.getByLabel("Các câu của bài mới").fill("Hello world | Xin chào\nGood morning | Chào buổi sáng");
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card).toHaveAttribute("data-step", "confirm");
  await expect(card).toContainText("2 câu");

  // Cancelling at confirm writes nothing.
  await card.getByRole("button", { name: "Hủy, không ghi" }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("dialog", { name: "Trợ lý hướng dẫn" }).getByLabel("Câu hỏi cho trợ lý").waitFor();

  // Redo and confirm: lesson is written and done offers Mở bài.
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("tạo bài mới từ văn bản dán");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  const card2 = panel.getByTestId("tool-card");
  await card2.getByLabel("Các câu của bài mới").fill("Hello world | Xin chào\nGood morning | Chào buổi sáng");
  await card2.getByRole("button", { name: "Xem tóm tắt" }).click();
  await card2.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card2).toHaveAttribute("data-step", "done");
  await expect(card2.getByRole("button", { name: "Mở bài" })).toBeVisible();
  await card2.getByRole("link", { name: "Về thư viện" }).click();
  await expect(page.getByText("Hello world", { exact: false }).first()).toBeVisible();
});

test("guide enrich flow drafts offline by pasting, confirms, then undoes via second confirmation", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  // Seed one lesson through create flow (offline manual path).
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("tạo bài mới từ văn bản dán");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  let card = panel.getByTestId("tool-card");
  await card.getByLabel("Các câu của bài mới").fill("Hello world | Xin chào");
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await card.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await card.getByRole("button", { name: "Xong" }).click();

  await panel.getByLabel("Câu hỏi cho trợ lý").fill("dịch lại bản dịch của bài này");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  card = panel.getByTestId("tool-card");
  await expect(card).toHaveAttribute("data-mode", "enrich");
  const lessonValue = await card.getByLabel("Chọn bài trong thư viện").evaluate((sel) => Array.from((sel as HTMLSelectElement).options).find((o) => o.textContent?.includes("Hello world"))?.value);
  await card.getByLabel("Chọn bài trong thư viện").selectOption(lessonValue ?? "");
  await card.getByRole("checkbox").first().check();
  await card.getByRole("button", { name: "Sinh bản nháp" }).click();
  await expect(card).toHaveAttribute("data-step", "draft", { timeout: 20000 });
  // No Worker seeded: offline manual draft is honestly labelled and UNselected,
  // so it cannot be written back as if it were a fresh AI translation.
  await expect(card).toContainText("Chưa dịch lại bằng AI");
  const draftCheckbox = card.getByLabel(/Câu 1:/);
  await expect(draftCheckbox).not.toBeChecked();
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card).toHaveAttribute("data-step", "draft");
  await expect(card.getByRole("alert")).toContainText("Hãy chọn ít nhất một câu để ghi.");
  await card.getByLabel("Bản nháp câu 1").fill("Xin chào mới");
  // Explicit opt-in after editing the manual draft, then confirm-before-write applies.
  await draftCheckbox.check();
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card).toHaveAttribute("data-step", "confirm");
  await card.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await card.getByRole("button", { name: "Hoàn tác" }).click();
  await card.getByRole("button", { name: "Khôi phục bản cũ" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await expect(card).toContainText("Đã khôi phục");
});

test("guide clean flow drafts light offline, confirms, and points to the note for the original (no auto-restore)", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  await panel.getByLabel("Câu hỏi cho trợ lý").fill("tạo bài mới từ văn bản dán");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  let card = panel.getByTestId("tool-card");
  await card.getByLabel("Các câu của bài mới").fill("um I I think we we should go.");
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await card.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await card.getByRole("button", { name: "Xong" }).click();

  await panel.getByLabel("Câu hỏi cho trợ lý").fill("dọn lặp từ trong bài này");
  await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  card = panel.getByTestId("tool-card");
  await expect(card).toHaveAttribute("data-mode", "clean");
  const lessonValue = await card.getByLabel("Chọn bài trong thư viện").evaluate((sel) => Array.from((sel as HTMLSelectElement).options).find((o) => o.textContent?.includes("um I I think"))?.value);
  await card.getByLabel("Chọn bài trong thư viện").selectOption(lessonValue ?? "");
  await card.getByRole("checkbox").first().check();
  await card.getByRole("button", { name: "Sinh bản nháp" }).click();
  await expect(card).toHaveAttribute("data-step", "draft");
  await expect(card.getByLabel("Bản đã dọn câu 1")).toHaveValue("I think we should go.");
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card).toHaveAttribute("data-step", "confirm");
  await card.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await expect(card).toContainText("ghi chú (note)");
  await expect(card.getByRole("button", { name: "Hoàn tác" })).toHaveCount(0);
});

test("chat shortcuts for resegment/enrich/clean resolve the only lesson and reach draft or confirm", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  const ask = async (text: string) => {
    await panel.getByLabel("Câu hỏi cho trợ lý").fill(text);
    await panel.getByLabel("Câu hỏi cho trợ lý").press("Enter");
  };
  // Seed one lesson via the create form.
  await ask("tạo bài mới từ văn bản dán");
  let card = panel.getByTestId("tool-card");
  await card.getByLabel("Các câu của bài mới").fill("um I I think we we should go. | Tôi nghĩ nên đi.");
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await card.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await card.getByRole("button", { name: "Xong" }).click();

  // Resegment from free chat: auto-selects the only lesson and lands on the confirmation box.
  await ask("Tách câu này thành 2 câu ngắn: um I I think we we should go.");
  card = panel.getByTestId("tool-card");
  await expect(card).toHaveAttribute("data-mode", "resegment");
  await expect(card).toHaveAttribute("data-step", "confirm");
  await expect(card).toContainText("Chưa có gì được ghi cho tới khi bạn xác nhận");
  await card.getByRole("button", { name: "Hủy, không ghi" }).click();
  await expect(card).toHaveCount(0);

  // Enrich from free chat: auto-selects and lands on the draft step.
  await ask("Dịch lại câu này sang tiếng Việt: um I I think we we should go.");
  card = panel.getByTestId("tool-card");
  await expect(card).toHaveAttribute("data-mode", "enrich", { timeout: 20000 });
  await expect(card).toHaveAttribute("data-step", "draft", { timeout: 20000 });
  await card.getByRole("button", { name: "Hủy, không ghi" }).click();
  await expect(card).toHaveCount(0);

  // Clean from free chat: auto-selects and lands on the draft step with cleaned text.
  await ask("Dọn các câu trùng lặp trong bài này: um I I think we we should go.");
  card = panel.getByTestId("tool-card");
  await expect(card).toHaveAttribute("data-mode", "clean");
  await expect(card).toHaveAttribute("data-step", "draft");
  await expect(card.getByLabel("Bản đã dọn câu 1")).toHaveValue("I think we should go.");
  await card.getByLabel("Bản đã dọn câu 1").fill("I think we should go.");
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card).toHaveAttribute("data-step", "confirm");
  await expect(card).toContainText("Chưa có gì được ghi cho tới khi bạn xác nhận");
  await card.getByRole("button", { name: "Hủy, không ghi" }).click();
  await expect(card).toHaveCount(0);
});

test("guide JSON import (ADR 0162): valid JSON via /import entry -> confirm -> lesson; bad JSON errors without writing", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/import");
  await page.waitForLoadState("networkidle");
  await page.locator(".advanced-toggle").click();
  await page.getByRole("button", { name: "Nhập bằng AI (dán JSON)" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  const card = panel.getByTestId("tool-card");
  await expect(card).toHaveAttribute("data-mode", "create");
  await expect(card).toHaveAttribute("data-step", "collect");
  await expect(card.getByLabel("Dán JSON AI đã tạo")).toBeVisible();
  await expect(card.getByRole("button", { name: "Chép câu lệnh mẫu" })).toBeVisible();

  // Bad JSON: error names the sentence, nothing written.
  await card.getByLabel("Dán JSON AI đã tạo").fill('{"sentences":[{"text":"One"},{"translation":"x"}]}');
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card.getByRole("alert")).toContainText("Câu 2 thiếu phần text");
  await expect(card).toHaveAttribute("data-step", "collect");

  // Valid JSON: confirm step, then write, then Mở bài.
  await card.getByLabel("Dán JSON AI đã tạo").fill('{"title":"JSON AI bài thử","sentences":[{"text":"Hello from JSON","translation":"Xin chào từ JSON"}]}');
  await card.getByRole("button", { name: "Xem tóm tắt" }).click();
  await expect(card).toHaveAttribute("data-step", "confirm");
  await card.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await expect(card.getByRole("button", { name: "Mở bài" })).toBeVisible();
  await card.getByRole("link", { name: "Về thư viện" }).click();
  await expect(page.getByText("JSON AI bài thử", { exact: false }).first()).toBeVisible();
});

test("guide chat imports pasted lesson JSON after confirmation and shows validation errors", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mở trợ lý hướng dẫn" }).click();
  const panel = page.getByRole("dialog", { name: "Trợ lý hướng dẫn" });
  const input = panel.getByLabel("Câu hỏi cho trợ lý");
  const paste = async (json: string) => {
    await input.fill(json);
    await input.press("Enter");
    const confirmation = panel.getByTestId("guide-json-confirm");
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole("button", { name: "Xác nhận nhập" }).click();
  };
  const lessonHeading = (title: string) => page.getByRole("heading", { name: title, exact: true });

  await paste('{"title":"JSON lỗi","sentences":[{"text":"One"},{"translation":"x"}]}');
  const card = panel.getByTestId("tool-card");
  await expect(card).toHaveAttribute("data-step", "collect");
  await expect(card.getByRole("alert")).toContainText("Câu 2 thiếu phần text");
  await expect(lessonHeading("JSON lỗi")).toHaveCount(0);

  await paste('{"title":"JSON dán vào chat","sentences":[{"text":"Hello from chat","translation":"Xin chào từ chat"}]}');
  await expect(card).toHaveAttribute("data-step", "confirm");
  await expect(card).toContainText("JSON dán vào chat");
  await expect(lessonHeading("JSON dán vào chat")).toHaveCount(0);
  await card.getByRole("button", { name: "Xác nhận ghi" }).click();
  await expect(card).toHaveAttribute("data-step", "done");
  await expect(lessonHeading("JSON dán vào chat")).toBeVisible();
});

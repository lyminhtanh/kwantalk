import { expect, test } from "@playwright/test";
import { stubSpeech } from "./fixtures/speech";

// ADR 0129: very long EN/VI text and an unspaced long word must wrap inside
// the stage (no horizontal overflow) and never push the reveal transport or
// the Ổn/Chưa ổn grade buttons off-screen; long titles wrap inside home cards.

const LONG_WORD = "supercalifragilisticexpialidocious".repeat(6);
const LONG_EN = `This is a very long practice sentence that keeps going with many clauses and details so that it wraps across roughly fourteen lines on a narrow phone screen ${LONG_WORD} and still continues with more words after that long unspaced token so the stage text area has to scroll vertically while the controls stay pinned at the bottom.`;
const LONG_VI = `Đây là câu dịch tiếng Việt rất dài đi kèm với câu tiếng Anh ở trên, gồm nhiều mệnh đề nối tiếp nhau để khi hiển thị trên màn hình hẹp sẽ xuống dòng nhiều lần ${LONG_WORD} và vẫn còn thêm chữ phía sau từ dài không dấu cách đó.`;
const LONG_TITLE = `Bài học ${LONG_WORD} với tiêu đề cực dài không ngắt quãng`;

async function seed(page: import("@playwright/test").Page) {
  await page.addInitScript((data) => {
    const lessons = [{
      id: "long-text-1",
      title: data.title,
      createdAt: "2026-01-01T00:00:00.000Z",
      pairs: [{ id: "p1", english: data.en, vietnamese: data.vi, difficult: false }],
      currentIndex: 0,
      completed: false,
      sample: false,
    }];
    localStorage.setItem("pimsleur.custom-lessons.v1", JSON.stringify({ version: 1, lessons }));
  }, { title: LONG_TITLE, en: LONG_EN, vi: LONG_VI });
}

for (const [name, vp] of [["390x844", { width: 390, height: 844 }], ["360x740", { width: 360, height: 740 }]] as const) {
  test(`stage wraps long text and pins grade controls (${name}, ADR 0129)`, async ({ page }) => {
    await stubSpeech(page);
    await seed(page);
    await page.setViewportSize(vp);
    await page.goto("/");
    const card = page.getByTestId("recent-lesson").filter({ hasText: LONG_WORD.slice(0, 20) }).first();
    await expect(card).toBeVisible({ timeout: 15_000 });
    const cardBox = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { scrollW: el.scrollWidth, clientW: el.clientWidth, right: r.right };
    });
    expect(cardBox.scrollW, "home card horizontal overflow").toBeLessThanOrEqual(cardBox.clientW + 1);
    expect(cardBox.right).toBeLessThanOrEqual(vp.width + 1);
    await card.locator("button.play-fab").click();
    const stage = page.getByRole("dialog");
    // Skip the speak countdown ("Xong rồi") to land on the reveal phase.
    await stage.getByRole("button", { name: "Xong rồi" }).click({ timeout: 20_000 });
    await expect(stage.getByTestId("self-grade")).toBeVisible({ timeout: 20_000 });
    const m = await stage.evaluate((el) => {
      const body = el.querySelector(".player-body")!;
      const pick = (sel: string) => {
        const r = el.querySelector(sel)!.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
      };
      return {
        bodyScrollW: body.scrollWidth, bodyClientW: body.clientWidth,
        bodyScrollH: body.scrollHeight, bodyClientH: body.clientHeight,
        transport: pick('[data-testid="reveal-transport"]'),
        grade: pick('[data-testid="self-grade"]'),
        ok: pick('[data-testid="self-grade"] .btn.primary'),
      };
    });
    expect(m.bodyScrollW, "player-body horizontal overflow").toBeLessThanOrEqual(m.bodyClientW + 1);
    for (const [label, r] of [["transport", m.transport], ["self-grade", m.grade], ["Ổn button", m.ok]] as const) {
      expect(r.top, `${label} above fold`).toBeGreaterThanOrEqual(0);
      expect(r.bottom, `${label} below fold`).toBeLessThanOrEqual(vp.height + 1);
      expect(r.right, `${label} past right edge`).toBeLessThanOrEqual(vp.width + 1);
    }
    expect(m.ok.height, "Ổn tap target >=48px").toBeGreaterThanOrEqual(48);
    const shotDir = process.env.LONGTEXT_SHOT_DIR;
    if (shotDir) await page.screenshot({ path: `${shotDir}/stage-${name}.png` });
  });
}

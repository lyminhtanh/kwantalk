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
        getVoices: () => [{ voiceURI: "en-a", name: "Alice", lang: "en-US" }],
        addEventListener() {},
        removeEventListener() {},
      },
    });
  });
}

type NavTabSnapshot = {
  href: string | null;
  text: string;
  current: string | null;
  background: string;
  fontWeight: string;
  iconDisplay: string;
  iconBox: { width: number; height: number } | null;
  labelHeight: number;
};

type NavSnapshot = {
  className: string;
  height: number;
  background: string;
  tabs: NavTabSnapshot[];
};

async function navSnapshot(page: Page): Promise<NavSnapshot> {
  return page.evaluate(() => {
    const nav = document.querySelector(".tabbar");
    if (!nav) throw new Error("tabbar not found");
    const tabs = [...nav.querySelectorAll(".tab")].map((tab) => {
      const label = tab.querySelectorAll("span")[1];
      return {
        href: tab.getAttribute("href"),
        text: label?.textContent?.trim() ?? "",
        current: tab.getAttribute("aria-current"),
        background: getComputedStyle(tab).backgroundColor,
        fontWeight: getComputedStyle(tab).fontWeight,
        iconDisplay: getComputedStyle(tab.querySelector(".tab-icon") as Element).display,
        // ADR 0075: all four tabs use the shared SVG set at the 20px tab token
        iconBox: (() => { const r = tab.querySelector(".tab-icon svg")?.getBoundingClientRect(); return r ? { width: r.width, height: r.height } : null; })(),
        labelHeight: label ? label.getBoundingClientRect().height : 0,
      };
    });
    return {
      className: nav.className,
      height: nav.getBoundingClientRect().height,
      background: getComputedStyle(nav).backgroundColor,
      tabs,
    };
  });
}

async function prepare(page: Page, opts: { scheduleOn?: boolean; lang?: "vi" | "en"; scheme?: "light" | "dark" } = {}) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: opts.scheme ?? "light" });
  await stubSpeech(page);
  await page.addInitScript((enabled) => {
    localStorage.setItem("kwankii.schedule.v1", JSON.stringify({ enabled }));
  }, opts.scheduleOn ?? false);
  if (opts.lang === "en") {
    await page.addInitScript(() => {
      localStorage.setItem("kwankii.settings.v1", JSON.stringify({ uiLang: "en" }));
    });
  }
}

function expectOneLineLabels(snap: NavSnapshot) {
  for (const tab of snap.tabs) {
    expect(tab.labelHeight, `${tab.text} label wraps`).toBeLessThanOrEqual(20);
    expect(tab.iconDisplay, `${tab.text} icon hidden`).not.toBe("none");
    expect(tab.iconBox, `${tab.text} icon not a measurable SVG`).not.toBeNull();
    expect(Math.abs(tab.iconBox!.width - 20), `${tab.text} icon width`).toBeLessThanOrEqual(1);
    expect(Math.abs(tab.iconBox!.height - 20), `${tab.text} icon height`).toBeLessThanOrEqual(1);
  }
}

test("PO-1/PO-2/PO-3: one generic tabbar on every route, Settings last, no topbar gear", async ({ page }) => {
  await prepare(page, { scheduleOn: true });
  const routes: Array<[string, string]> = [
    ["/", "Học"],
    ["/schedule", "Lịch ôn"],
    ["/my-lessons", "Thư viện"],
    ["/settings", "Cài đặt"],
  ];
  const heights: number[] = [];
  for (const [path, label] of routes) {
    await page.goto(path);
    const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(4);
    const snap = await navSnapshot(page);
    expect(snap.className).toBe("tabbar");
    heights.push(snap.height);
    expect(snap.tabs.map((tab) => tab.text)).toEqual(["Học", "Lịch ôn", "Thư viện", "Cài đặt"]);
    expect(snap.tabs.map((tab) => tab.href)).toEqual(["/", "/schedule", "/my-lessons", "/settings"]);
    const current = snap.tabs.filter((tab) => tab.current === "page");
    expect(current).toHaveLength(1);
    expect(current[0].text).toBe(label);
    expect(current[0].background).not.toBe("rgba(0, 0, 0, 0)");
    expect(current[0].fontWeight).toBe("600");
    expectOneLineLabels(snap);
    await expect(page.locator(".topbar").getByText("⚙", { exact: true })).toHaveCount(0);
    expect(await page.locator("main.shell-library").count()).toBe(path === "/my-lessons" ? 1 : 0);
    // ADR 0096: Library had the global header "Thêm bài" stacked on the page's own identical button.
    // Only the header one remains, so exactly one visible "Thêm bài" link on /my-lessons.
    if (path === "/my-lessons") {
      const addLinks = page.getByRole("link", { name: /Thêm bài/ });
      await expect(addLinks).toHaveCount(1);
      await expect(addLinks.first()).toBeVisible();
      await expect(page.locator(".topbar").getByRole("link", { name: /Thêm bài/ })).toHaveCount(1);
      await expect(page.locator(".lib-add")).toHaveCount(0);
    }
  }
  expect(new Set(heights).size).toBe(1);

  await page.goto("/import");
  await expect(page.getByRole("navigation", { name: "Điều hướng chính" })).toBeVisible();
  let snap = await navSnapshot(page);
  expect(snap.className).toBe("tabbar");
  expect(snap.tabs.filter((tab) => tab.current === "page")).toHaveLength(0);
  await expect(page.locator(".topbar").getByRole("link", { name: /Thêm bài/ })).toHaveCount(0);
  await expect(page.locator(".topbar").getByText("⚙", { exact: true })).toHaveCount(0);

  await page.goto("/about");
  await expect(page.getByRole("navigation", { name: "Điều hướng chính" })).toBeVisible();
  snap = await navSnapshot(page);
  expect(snap.tabs.filter((tab) => tab.current === "page")).toHaveLength(0);
});

test("ADR 0113: at >=1024px the nav is a top header bar (brand + 4 tabs + Thêm bài), not a bottom tabbar", async ({ page }) => {
  await prepare(page, { scheduleOn: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const routes: Array<[string, string]> = [
    ["/", "Học"],
    ["/schedule", "Lịch ôn"],
    ["/my-lessons", "Thư viện"],
    ["/settings", "Cài đặt"],
  ];
  for (const [path, label] of routes) {
    await page.goto(path);
    const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveCount(4);
    const snap = await navSnapshot(page);
    expect(snap.className).toBe("tabbar");
    expect(snap.tabs.map((tab) => tab.text)).toEqual(["Học", "Lịch ôn", "Thư viện", "Cài đặt"]);
    expect(snap.tabs.map((tab) => tab.href)).toEqual(["/", "/schedule", "/my-lessons", "/settings"]);
    const current = snap.tabs.filter((tab) => tab.current === "page");
    expect(current).toHaveLength(1);
    expect(current[0].text).toBe(label);
    expect(current[0].fontWeight).toBe("600");
    // Header-bar geometry: pinned to the top of the viewport, and the brand
    // wordmark is visible (it is display:none on mobile).
    const navBox = await nav.boundingBox();
    expect(navBox).not.toBeNull();
    expect(navBox!.y).toBeLessThanOrEqual(1);
    expect(navBox!.y + navBox!.height).toBeLessThan(450);
    await expect(page.getByTestId("tabbar-brand")).toBeVisible();
    await expect(page.getByTestId("tabbar-brand")).toHaveText("KwanTalk");
    await expect(page.getByTestId("main-nav")).toBeVisible();
  }
  // Thêm bài shares the header band on desktop routes (single topbar instance).
  await page.goto("/");
  const add = page.locator(".topbar").getByRole("link", { name: /Thêm bài/ });
  await expect(add).toBeVisible();
  const addBox = await add.boundingBox();
  const navBox = await page.getByTestId("main-nav").boundingBox();
  expect(addBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(Math.abs(addBox!.y - navBox!.y)).toBeLessThanOrEqual(navBox!.height);
});

test("ADR 0113: below 1024px the brand wordmark stays hidden and the tabbar is at the bottom", async ({ page }) => {
  await prepare(page, { scheduleOn: true });
  await page.goto("/");
  await expect(page.getByTestId("tabbar-brand")).toBeHidden();
  const navBox = await page.getByTestId("main-nav").boundingBox();
  expect(navBox).not.toBeNull();
  expect(navBox!.y + navBox!.height).toBeGreaterThan(800);
});

test("PO-2: four tabs even when schedule reminders are off, Settings tab still last", async ({ page }) => {
  await prepare(page, { scheduleOn: false });
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Cài đặt" })).toBeVisible();
  const snap = await navSnapshot(page);
  expect(snap.tabs.map((tab) => tab.text)).toEqual(["Học", "Lịch ôn", "Thư viện", "Cài đặt"]);
  expect(snap.tabs.filter((tab) => tab.current === "page").map((tab) => tab.text)).toEqual(["Cài đặt"]);
  // ADR 0054: nothing due in this fresh profile, so no badge on the schedule tab.
  await expect(page.getByTestId("schedule-tab-badge")).toHaveCount(0);
});

test("PO-1: the generic tabbar is identical in the dark theme", async ({ page }) => {
  await prepare(page, { scheduleOn: true, scheme: "dark" });
  const heights: number[] = [];
  for (const path of ["/", "/my-lessons", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link")).toHaveCount(4);
    const snap = await navSnapshot(page);
    expect(snap.className).toBe("tabbar");
    heights.push(snap.height);
    const current = snap.tabs.filter((tab) => tab.current === "page");
    expect(current).toHaveLength(1);
    expect(current[0].background).not.toBe("rgba(0, 0, 0, 0)");
    expect(current[0].fontWeight).toBe("600");
    expectOneLineLabels(snap);
  }
  expect(new Set(heights).size).toBe(1);
});

test("PO-2/PO-5: tab labels render in English from the existing keys", async ({ page }) => {
  await prepare(page, { scheduleOn: true, lang: "en" });
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link")).toHaveCount(4);
  const snap = await navSnapshot(page);
  expect(snap.tabs.map((tab) => tab.text)).toEqual(["Learn", "Review", "Library", "Settings"]);
  expect(snap.tabs.filter((tab) => tab.current === "page").map((tab) => tab.text)).toEqual(["Settings"]);
  expectOneLineLabels(snap);
});

for (const scheme of ["light", "dark"] as const) {
  for (const scheduleOn of [true, false]) {
    test(`PO-4: mini-player and guide never overlap the tabbar at 390px (${scheme}, schedule ${scheduleOn ? "on" : "off"})`, async ({ page }) => {
      // ADR 0050: the mini regains the speed cycler (media standard) — this
      // geometry check covers the resulting button row at 390px.
      // ADR 0063: the mini speed chip now also opens a hold-picker upward;
      // its 390px fit (no FAB/tabbar overlap) is asserted in
      // player-mini.spec.ts, and this gate still covers the mini/FAB/tabbar
      // geometry with the picker closed.
      await prepare(page, { scheduleOn, scheme });
      await page.goto("/");
      await page.getByTestId("sample-lesson").locator("button.play-fab").click();
      await page.getByRole("dialog").getByRole("button", { name: "Thoát" }).click();
      await expect(page.getByTestId("mini-player")).toBeVisible();

      const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
      const fab = page.getByRole("button", { name: "Mở trợ lý hướng dẫn" });
      const stops: Array<[string, string]> = [
        ["Học", "/"],
        ["Thư viện", "/my-lessons"],
        ["Cài đặt", "/settings"],
      ];
      for (const [label, path] of stops) {
        if (!page.url().endsWith(path)) await nav.getByRole("link", { name: label }).click();
        await expect(page.locator(".tabbar .tab[aria-current='page']")).toContainText(label);
        const navBox = await nav.boundingBox();
        expect(navBox).not.toBeNull();
        const miniBox = await page.getByTestId("mini-player").boundingBox();
        expect(miniBox, `mini on ${path}`).not.toBeNull();
        expect(miniBox!.y + miniBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
        // Audit B #4 (2026-12-15): on mobile Settings the guide FAB is hidden
        // so it cannot cover the "Mở" link rows while scrolling. A hidden FAB
        // cannot overlap the tabbar; boundingBox() would wait forever for it
        // to become visible, so assert hidden instead and skip FAB/panel.
        if (path === "/settings") {
          await expect(fab, `guide fab hidden on ${path}`).toBeHidden();
          continue;
        }
        const fabBox = await fab.boundingBox();
        expect(fabBox, `guide fab on ${path}`).not.toBeNull();
        expect(fabBox!.y + fabBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
        // ADR 0053: the taller mini (close button) must not reach the guide FAB.
        expect(fabBox!.y + fabBox!.height, `guide fab above mini on ${path}`).toBeLessThanOrEqual(miniBox!.y + 1);

        await fab.click();
        const panel = page.locator(".guide-panel");
        await expect(panel).toBeVisible();
        const panelBox = await panel.boundingBox();
        expect(panelBox, `guide panel on ${path}`).not.toBeNull();
        expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
        await page.getByRole("button", { name: "Đóng trợ lý" }).click();
        await expect(panel).toBeHidden();
      }
    });
  }
}

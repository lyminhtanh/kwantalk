import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readThemePref, resolveTheme } from "./theme.ts";

const saved = { localStorage: globalThis.localStorage, window: globalThis.window };

afterEach(() => {
  globalThis.localStorage = saved.localStorage;
  globalThis.window = saved.window;
});

function stub(pref, systemDark) {
  const store = pref === null ? {} : { "kwankii.theme": pref };
  globalThis.localStorage = { getItem: (key) => store[key] ?? null };
  globalThis.window = { matchMedia: () => ({ matches: systemDark }) };
}

test("stored preferences round-trip, anything else falls back to system", () => {
  stub("contrast", false);
  assert.equal(readThemePref(), "contrast");
  stub("dark", false);
  assert.equal(readThemePref(), "dark");
  stub("nonsense", true);
  assert.equal(readThemePref(), "system");
  stub(null, true);
  assert.equal(readThemePref(), "system");
});

test("system resolves by the OS color scheme, explicit picks resolve to themselves", () => {
  stub(null, true);
  assert.equal(resolveTheme("system"), "dark");
  stub(null, false);
  assert.equal(resolveTheme("system"), "light");
  assert.equal(resolveTheme("contrast"), "contrast");
  assert.equal(resolveTheme("light"), "light");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { BRAND_PALETTES } from "./brand.ts";

function luminance(hex) {
  const c = hex.replace("#", "").match(/.{2}/g).map((v) => parseInt(v, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("onDanger text meets 4.5:1 on the danger fill in every theme (ADR 0115)", () => {
  for (const [name, palette] of Object.entries(BRAND_PALETTES)) {
    assert.ok(contrast(palette.onDanger, palette.danger) >= 4.5, `${name}: onDanger vs danger`);
  }
});

test("danger text on surface/danger fill is never the label colour for the filled confirm", () => {
  // Regression guard for the invisible-label bug: red text must not sit on red fill.
  for (const palette of Object.values(BRAND_PALETTES)) {
    assert.notEqual(palette.onDanger, palette.danger);
  }
});

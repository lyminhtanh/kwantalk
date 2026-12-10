import assert from "node:assert/strict";
import test from "node:test";
import { appVersionLine, formatBuildTime } from "./app-version.ts";

// ADR 0076: the settings version line is plain text built from name, the
// about.version label, and the optional sha / build-time segments.
test("formatBuildTime renders dd/mm/yyyy HH:mm in Asia/Ho_Chi_Minh", () => {
  // 2026-12-10T04:21:00Z is 11:21 the same day in Ho Chi Minh (UTC+7).
  assert.equal(formatBuildTime("2026-12-10T04:21:00.000Z"), "10/12/2026 11:21");
  assert.equal(formatBuildTime(""), "");
  assert.equal(formatBuildTime("not-a-date"), "");
});

test("appVersionLine joins non-empty segments with ' · ' and drops missing ones", () => {
  assert.equal(
    appVersionLine("Phiên bản 1.0.0", "2d5ab95", "2026-12-10T04:21:00.000Z"),
    "KwanTalk · Phiên bản 1.0.0 · 2d5ab95 · 10/12/2026 11:21",
  );
  assert.equal(appVersionLine("Phiên bản 1.0.0", "", ""), "KwanTalk · Phiên bản 1.0.0");
  assert.equal(appVersionLine("Phiên bản 1.0.0", "2d5ab95", ""), "KwanTalk · Phiên bản 1.0.0 · 2d5ab95");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { glossJargon } from "./gloss.ts";

test("glosses jargon at first use only (vi)", () => {
  const out = glossJargon("Worker chỉ có một chỗ. Worker thứ hai giữ nguyên. Tệp .json và .zip có bản quyền.", "vi");
  assert.match(out, /Worker \(chỗ lưu trên mạng của app\) chỉ có một chỗ\. Worker thứ hai/);
  assert.match(out, /\.json \(tệp chữ/);
  assert.match(out, /\.zip \(tệp nén/);
  assert.match(out, /bản quyền \(quyền dùng/);
});
test("glosses jargon in English", () => {
  const out = glossJargon("The Worker stores it. A .zip may hit copyright.", "en");
  assert.match(out, /Worker \(the app's online storage\)/);
  assert.match(out, /\.zip \(a compressed file/);
  assert.match(out, /copyright \(someone else's rights/);
});
test("plain text unchanged", () => {
  assert.equal(glossJargon("Chào bạn, hãy bấm Phát.", "vi"), "Chào bạn, hãy bấm Phát.");
});

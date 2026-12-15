import { test } from "node:test";
import assert from "node:assert/strict";
import { glossJargon } from "./gloss.ts";

test("glosses jargon at first use, original wording stays contiguous (vi)", () => {
  const out = glossJargon("Chưa có Worker/Directory cộng đồng nào được cấu hình nên chưa tìm được. Worker lần hai giữ nguyên. Tệp .json và .zip này có bản quyền.", "vi");
  assert.match(out, /^Chưa có Worker\/Directory cộng đồng nào được cấu hình nên chưa tìm được \(Worker: chỗ lưu trên mạng của app\)\./);
  assert.match(out, /Worker lần hai giữ nguyên/);
  assert.match(out, /\.json: tệp chữ/);
  assert.match(out, /\.zip: tệp nén/);
  assert.match(out, /bản quyền: quyền dùng/);
});
test("original phrase with compound term is never split", () => {
  const out = glossJargon("Chưa có Worker/Directory cộng đồng nào được cấu hình", "vi");
  assert.ok(out.startsWith("Chưa có Worker/Directory cộng đồng nào được cấu hình"));
});
test("glosses jargon in English", () => {
  const out = glossJargon("The Worker stores it. A .zip may hit copyright.", "en");
  assert.match(out, /The Worker stores it \(Worker: the app's online storage\)\./);
  assert.match(out, /\.zip: a compressed file/);
  assert.match(out, /copyright: someone else's rights/);
});
test("plain text unchanged", () => {
  assert.equal(glossJargon("Chào bạn, hãy bấm Phát.", "vi"), "Chào bạn, hãy bấm Phát.");
});

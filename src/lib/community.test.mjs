import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPublishBody, communitySourceId, entryOrigin, parseSearchQuery, whyNotPublishable } from "./community.ts";
import { matchCommunityIntent } from "./guide/flow/intents.ts";

const pair = (english, vietnamese) => ({ english, vietnamese });
const lesson = (extra = {}) => ({ id: "0b1c2d3e-aaaa-bbbb-cccc-1234567890ab", title: "At the restaurant", pairs: [pair("A table, please.", "Cho tôi một bàn.")], ...extra });

test("a lesson can be published only if every sentence has both parts and the sizes fit", () => {
  assert.equal(whyNotPublishable(lesson()), "");
  assert.match(whyNotPublishable(lesson({ pairs: [] })), /chưa có câu/);
  assert.match(whyNotPublishable(lesson({ pairs: [pair("Hi", "")] })), /bản dịch/);
  assert.match(whyNotPublishable(lesson({ pairs: [pair("  ", "Xin chào")] })), /bản dịch/);
  assert.match(whyNotPublishable(lesson({ pairs: Array.from({ length: 201 }, () => pair("a", "b")) })), /200/);
  assert.match(whyNotPublishable(lesson({ pairs: [pair("a".repeat(501), "b")] })), /quá dài/);
  assert.match(whyNotPublishable(lesson({ id: "l1" })), /mã cũ/);
});

test("the body sent to the Worker carries the tick, trimmed text, and only a known level", () => {
  const body = buildPublishBody(lesson({ pairs: [pair(" Hello ", " Xin chào ")] }), { level: "beginner", topic: " food ", displayName: " Alice " });
  assert.deepEqual(body, { title: "At the restaurant", language: "en", level: "beginner", topic: "food", displayName: "Alice", rights: true, sentences: [{ en: "Hello", vi: "Xin chào" }] });
  assert.equal(buildPublishBody(lesson(), { level: "expert", topic: "", displayName: "" }).level, "");
});

test("a search result's address gives its Worker host and lesson id, and nothing else is trusted", () => {
  assert.deepEqual(entryOrigin({ lesson_url: "https://alice.workers.dev/public/lessons/lesson-0001" }), { host: "alice.workers.dev", id: "lesson-0001" });
  for (const bad of ["http://alice.workers.dev/public/lessons/lesson-0001", "https://alice.workers.dev/public/lessons/x", "https://alice.workers.dev/other/lesson-0001", "nope", ""]) {
    assert.deepEqual(entryOrigin({ lesson_url: bad }), { host: "", id: "" }, bad);
  }
  assert.equal(communitySourceId("alice.workers.dev"), "community:alice.workers.dev");
});

test("a typed search keeps the topic words with their accents and picks out the level", () => {
  assert.deepEqual(parseSearchQuery("tìm bài về nhà hàng, dễ"), { q: "nhà hàng", level: "beginner" });
  assert.deepEqual(parseSearchQuery("tìm bài"), { q: "", level: "" });
  assert.deepEqual(parseSearchQuery("tìm bài du lịch trung bình"), { q: "du lịch", level: "intermediate" });
  assert.deepEqual(parseSearchQuery("find lessons about travel advanced"), { q: "travel", level: "advanced" });
  assert.deepEqual(parseSearchQuery("tìm bài đề thi"), { q: "đề thi", level: "" });
});

test("only a clear request starts publishing, unpublishing or searching", () => {
  assert.equal(matchCommunityIntent("đăng bài"), "publish");
  assert.equal(matchCommunityIntent("tôi muốn đăng bài cho mọi người"), "publish");
  assert.equal(matchCommunityIntent("chia sẻ bài này"), "publish");
  assert.equal(matchCommunityIntent("gỡ bài"), "unpublish");
  assert.equal(matchCommunityIntent("unpublish"), "unpublish");
  assert.equal(matchCommunityIntent("tìm bài về nhà hàng"), "search");
  assert.equal(matchCommunityIntent("tìm bài cộng đồng"), "search");
  assert.equal(matchCommunityIntent("find lessons about travel"), "search");
  assert.equal(matchCommunityIntent("làm sao đồng bộ bài sang máy khác"), null);
  assert.equal(matchCommunityIntent("tạo bài từ file mp3"), null);
  assert.equal(matchCommunityIntent("xóa một bài"), null);
  assert.equal(matchCommunityIntent("xyzzy plugh"), null);
});

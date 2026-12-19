import assert from "node:assert/strict";
import { test } from "node:test";

const { makeShareLink, readShareLink } = await import("./share-link.ts");

const lesson = {
  id: "share-test",
  title: "Tiếng Việt đẹp",
  pairs: [{ id: "p1", english: "Hello there.", vietnamese: "Xin chào. Tiếng Việt đẹp.", difficult: false }],
  createdAt: "2026-01-01T00:00:00.000Z",
  currentIndex: 0,
  completed: false,
};

test("share link roundtrips a Vietnamese lesson via /share#lesson= with pako gzip", () => {
  const link = makeShareLink("https://kwantalk.pages.dev", lesson);
  assert.ok(link);
  assert.match(link, /^https:\/\/kwantalk\.pages\.dev\/share#lesson=[A-Za-z0-9_-]+$/);
  const decoded = readShareLink(link.slice(link.indexOf("#")));
  assert.equal(decoded.id, "share-test");
  assert.equal(decoded.title, "Tiếng Việt đẹp");
  assert.equal(decoded.pairs[0].vietnamese, "Xin chào. Tiếng Việt đẹp.");
});

test("share link is much smaller than raw JSON for a large lesson", () => {
  const pairs = Array.from({ length: 200 }, (_, i) => ({
    id: `pair-${i}`,
    english: `English sentence number ${i}.`,
    vietnamese: `Câu tiếng Việt số ${i}.`,
    difficult: false,
  }));
  const big = { ...lesson, pairs };
  const link = makeShareLink("https://kwantalk.pages.dev", big);
  assert.ok(link);
  assert.ok(link.length < JSON.stringify(big).length);
  const decoded = readShareLink(link.slice(link.indexOf("#")));
  assert.equal(decoded.pairs.length, 200);
});

test("readShareLink rejects malformed hashes", () => {
  assert.equal(readShareLink(""), null);
  assert.equal(readShareLink("#lesson=not-valid-gzip"), null);
});

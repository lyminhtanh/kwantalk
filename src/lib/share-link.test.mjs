import assert from "node:assert/strict";
import { test } from "node:test";
import * as pako from "pako";
import { makeShareLink, readShareLink } from "./share-link.ts";

const lesson = {
  id: "share-test",
  title: "Bài học tiếng Việt",
  createdAt: "2026-01-01T00:00:00.000Z",
  currentIndex: 1,
  completed: true,
  pairs: [{ id: "p1", english: "Hello there.", vietnamese: "Xin chào.", difficult: false }],
};

test("share links use Pako deflate and preserve lesson content on read", () => {
  const link = makeShareLink("https://example.test", lesson);
  assert.ok(link);
  const match = link.match(/^https:\/\/example\.test\/share#lesson=([A-Za-z0-9_-]+)$/);
  assert.ok(match);
  const encoded = match[1].replace(/-/g, "+").replace(/_/g, "/");
  const compressed = Buffer.from(encoded + "=".repeat((4 - encoded.length % 4) % 4), "base64");
  assert.equal(Buffer.from(pako.inflate(compressed)).toString("utf8"), JSON.stringify({ id: lesson.id, title: lesson.title, pairs: lesson.pairs }));

  const parsed = readShareLink(new URL(link).hash);
  assert.deepEqual(parsed && { id: parsed.id, title: parsed.title, pairs: parsed.pairs }, { id: lesson.id, title: lesson.title, pairs: lesson.pairs });
});

import assert from "node:assert/strict";
import { test } from "node:test";

// voice-cache.ts opens IndexedDB only inside its async functions; the pure
// allTextsStored helper imports safely in Node.
const { allTextsStored } = await import("./voice-cache.ts");

const clip = (speaker, text, lang = "en") => ({ key: `aura-1|${speaker}|${lang}|${text}` });

test("allTextsStored: every sentence stored (any speaker, duplicates and blanks ignored)", () => {
  assert.equal(allTextsStored(["Hello.", " Hello.  ", ""], [clip("luna", "Hello.")], "en"), true);
  assert.equal(allTextsStored(["Hello.", "Bye."], [clip("asteria", "Hello."), clip("zeus", "Bye.")], "en"), true);
  assert.equal(allTextsStored(["Xin chào."], [clip("luna", "Xin chào.", "vi")], "vi"), true);
});

test("allTextsStored: a missing sentence or no sentences is not downloaded", () => {
  assert.equal(allTextsStored(["Hello.", "Bye."], [clip("asteria", "Hello.")], "en"), false);
  assert.equal(allTextsStored([], [clip("asteria", "Hello.")], "en"), false);
  assert.equal(allTextsStored(["  "], [], "en"), false);
  assert.equal(allTextsStored(["Hello."], [clip("asteria", "Hello.", "vi")], "en"), false);
});

import assert from "node:assert/strict";
import { test } from "node:test";

// voice-cache.ts opens IndexedDB only inside its async functions; the pure
// allTextsStored helper imports safely in Node.
const { allTextsStored } = await import("./voice-cache.ts");

const clip = (speaker, text) => ({ key: `aura-1|${speaker}|${text}` });

test("allTextsStored: every sentence stored (any speaker, duplicates and blanks ignored)", () => {
  assert.equal(allTextsStored(["Hello.", " Hello.  ", ""], [clip("luna", "Hello.")]), true);
  assert.equal(allTextsStored(["Hello.", "Bye."], [clip("asteria", "Hello."), clip("zeus", "Bye.")]), true);
});

test("allTextsStored: a missing sentence or no sentences is not downloaded", () => {
  assert.equal(allTextsStored(["Hello.", "Bye."], [clip("asteria", "Hello.")]), false);
  assert.equal(allTextsStored([], [clip("asteria", "Hello.")]), false);
  assert.equal(allTextsStored(["  "], []), false);
});

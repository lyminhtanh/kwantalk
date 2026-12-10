import assert from "node:assert/strict";
import test from "node:test";
import { clipWaitMs } from "./lessons.ts";

// ADR 0074: the step must end when the audible clip ends, so the wait is the clip
// length divided by the playback rate (0.75x longer, 1.25x shorter).
test("clipWaitMs divides the clip length by the rate", () => {
  assert.equal(clipWaitMs({ startMs: 1000, endMs: 3000 }, 1), 2000);
  assert.equal(clipWaitMs({ startMs: 1000, endMs: 3000 }, 0.75), 2000 / 0.75);
  assert.equal(clipWaitMs({ startMs: 1000, endMs: 3000 }, 1.25), 1600);
});

test("clipWaitMs falls back to rate 1 for a bogus rate and never goes negative", () => {
  assert.equal(clipWaitMs({ startMs: 0, endMs: 900 }, 0), 900);
  assert.equal(clipWaitMs({ startMs: 500, endMs: 100 }, 1), 0);
});

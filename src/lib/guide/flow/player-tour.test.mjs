import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_TOUR, runPlayerTour } from "./player-tour.ts";

const send = (state, type) => runPlayerTour(state, { type });

test("first visit: START shows step 1 (listen), NEXT walks listen → speak → settings → DONE", async () => {
  let s = await send(INITIAL_TOUR, "START");
  assert.equal(s.step, "listen");
  s = await send(s, "NEXT");
  assert.equal(s.step, "speak");
  s = await send(s, "NEXT");
  assert.equal(s.step, "settings");
  s = await send(s, "DONE");
  assert.equal(s.step, "done");
  assert.deepEqual(s.history, []);
});

test("BACK returns to the previous step and stops at the start", async () => {
  let s = await send(INITIAL_TOUR, "START");
  s = await send(s, "NEXT");
  assert.equal(s.step, "speak");
  s = await send(s, "BACK");
  assert.equal(s.step, "listen");
  s = await send(s, "BACK");
  assert.equal(s.step, "idle");
  s = await send(s, "BACK");
  assert.equal(s.step, "idle");
});

test("SKIP ends the tour from any step; terminal states ignore NEXT/BACK/SKIP", async () => {
  let s = await send(INITIAL_TOUR, "START");
  s = await send(s, "NEXT");
  s = await send(s, "SKIP");
  assert.equal(s.step, "skipped");
  for (const type of ["NEXT", "BACK", "SKIP", "DONE", "START"]) {
    assert.equal((await send(s, type)).step, "skipped", type);
  }
});

test("REPLAY resets to step 1 from done, skipped, and mid-tour; START does not restart shows-in-progress", async () => {
  let s = await send(INITIAL_TOUR, "START");
  s = await send(s, "NEXT");
  assert.equal((await send(s, "START")).step, "speak");
  assert.equal((await send(s, "REPLAY")).step, "listen");
  s = await send(s, "DONE"); // DONE only applies on the last step
  assert.equal(s.step, "speak");
  s = await send(s, "NEXT");
  s = await send(s, "DONE");
  assert.equal(s.step, "done");
  assert.equal((await send(s, "REPLAY")).step, "listen");
  const skipped = await send(await send(INITIAL_TOUR, "START"), "SKIP");
  assert.equal((await send(skipped, "REPLAY")).step, "listen");
});

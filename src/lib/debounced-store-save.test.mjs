import assert from "node:assert/strict";
import { test } from "node:test";
import { createDebouncedSaver } from "./debounced-store-save.ts";

// Manual clock: captures timers instead of using real time.
function fakeTimers() {
  const pending = new Map();
  let seq = 0;
  return {
    timers: {
      setTimeout: (fn) => { const id = ++seq; pending.set(id, fn); return id; },
      clearTimeout: (id) => pending.delete(id),
    },
    fireAll: () => { const fns = [...pending.values()]; pending.clear(); fns.forEach((fn) => fn()); },
    count: () => pending.size,
  };
}

test("debounce: rapid schedules collapse into one save with the latest value", () => {
  const saves = [];
  const clock = fakeTimers();
  const saver = createDebouncedSaver((v) => saves.push(v), 400, clock.timers);
  for (let i = 0; i < 100; i++) saver.schedule({ lessons: [`v${i}`] });
  assert.equal(saves.length, 0); // nothing written per keystroke
  assert.equal(clock.count(), 1); // one trailing timer, reset each schedule
  clock.fireAll();
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0], { lessons: ["v99"] });
  assert.equal(saver.pending, false);
});

test("debounce: flush writes the pending value immediately and cancels the timer", () => {
  const saves = [];
  const clock = fakeTimers();
  const saver = createDebouncedSaver((v) => saves.push(v), 400, clock.timers);
  saver.schedule("a");
  saver.schedule("b");
  saver.flush();
  assert.deepEqual(saves, ["b"]);
  assert.equal(clock.count(), 0);
  clock.fireAll(); // no double-write
  assert.deepEqual(saves, ["b"]);
});

test("debounce: flush with nothing pending is a no-op; cancel drops the value", () => {
  const saves = [];
  const clock = fakeTimers();
  const saver = createDebouncedSaver((v) => saves.push(v), 400, clock.timers);
  saver.flush();
  saver.schedule("x");
  saver.cancel();
  clock.fireAll();
  assert.deepEqual(saves, []);
  assert.equal(saver.pending, false);
});

test("debounce: a schedule after a flush starts a fresh cycle", () => {
  const saves = [];
  const clock = fakeTimers();
  const saver = createDebouncedSaver((v) => saves.push(v), 400, clock.timers);
  saver.schedule(1);
  clock.fireAll();
  saver.schedule(2);
  clock.fireAll();
  assert.deepEqual(saves, [1, 2]);
});

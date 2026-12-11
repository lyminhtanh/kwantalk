import assert from "node:assert/strict";
import { test } from "node:test";
import { createListenWindow, listenWindowRemaining } from "./listen-window.ts";

const START = 1_000_000;
const WINDOW = 5830; // "Vừa" pause level, as shipped

test("one deadline: silence ends the window exactly at start + windowMs", () => {
  const win = createListenWindow(START, WINDOW);
  assert.equal(win.deadlineAt, START + WINDOW);
  assert.equal(win.due(START + WINDOW - 1), false);
  assert.equal(win.due(START + WINDOW), true);
});

test("early speech never closes the window early (no settle cut mid-answer)", () => {
  const win = createListenWindow(START, WINDOW);
  win.noteActivity(START + 1000);
  win.noteSilence();
  // A >2s hesitant pause after the first phrase must not end listening before the deadline.
  assert.equal(win.deadlineAt, START + WINDOW);
  assert.equal(win.due(START + 3000), false);
  assert.equal(win.due(START + WINDOW), true);
});

test("fresh interim near the end extends the deadline instead of a hard cut", () => {
  const win = createListenWindow(START, WINDOW);
  const extended = win.noteActivity(START + WINDOW - 500);
  assert.equal(extended, START + WINDOW - 500 + 2000);
  assert.equal(win.due(START + WINDOW), false); // still speaking at the old deadline
  assert.equal(win.due(extended), false); // still speaking
  win.noteSilence();
  assert.equal(win.due(extended - 1), false);
  assert.equal(win.due(extended), true);
});

test("continued speech keeps extending; the deadline never shrinks", () => {
  const win = createListenWindow(START, WINDOW);
  win.noteActivity(START + WINDOW - 500);
  const again = win.noteActivity(START + WINDOW + 1000);
  assert.equal(again, START + WINDOW + 1000 + 2000);
  const notShrunk = win.noteActivity(START + 2000);
  assert.equal(notShrunk, again);
});

test("settleEnds mode (guide/practice): a final segment ends the window after the settle gap", () => {
  const win = createListenWindow(START, 10_000, 2000, { settleEnds: true });
  win.noteSegment(START + 1000);
  assert.equal(win.nextWakeAt(START + 1000), START + 3000);
  assert.equal(win.due(START + 2999), false);
  assert.equal(win.due(START + 3000), true);
});

test("settleEnds mode: fresh interim cancels the settle and the hard cap bounds speech", () => {
  const win = createListenWindow(START, 6000, 2000, { settleEnds: true });
  win.noteSegment(START + 1000);
  win.noteActivity(START + 2500);
  assert.equal(win.due(START + 3000), false); // settle cancelled by resumed speech
  assert.equal(win.due(START + 8999), false);
  assert.equal(win.due(START + 9000), true); // hard cap: windowMs + 3000, even while speaking
});

test("ring remaining fraction follows the same deadline, including extensions", () => {
  const win = createListenWindow(START, WINDOW);
  assert.equal(listenWindowRemaining(win.startedAt, win.deadlineAt, START), 1);
  assert.equal(listenWindowRemaining(win.startedAt, win.deadlineAt, START + WINDOW / 2), 0.5);
  assert.equal(listenWindowRemaining(win.startedAt, win.deadlineAt, START + WINDOW + 5000), 0);
  win.noteActivity(START + WINDOW - 500);
  // Mid-extension the ring is not empty even though the original window has passed.
  assert.ok(listenWindowRemaining(win.startedAt, win.deadlineAt, START + WINDOW) > 0);
  assert.equal(listenWindowRemaining(win.startedAt, win.deadlineAt, win.deadlineAt), 0);
});

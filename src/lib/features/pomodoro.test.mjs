import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adjustBreakMin, adjustWorkMin, formatClock, initialTimer, pause, resume,
  startWork, tick, DEFAULT_SETTINGS, WORK_MAX, BREAK_MIN,
} from "../../features/pomodoro/engine.ts";
import { appendSessions, defaultStored, parseStored, MAX_SESSIONS } from "../../features/pomodoro/storage.ts";
import { getFeatureManifest } from "./registry.ts";

const lesson = { id: "lesson-1", text: "Bài mẫu" };

test("defaults are 25/5 and steppers clamp while idle only (PO-O4)", () => {
  assert.deepEqual(DEFAULT_SETTINGS, { workMin: 25, breakMin: 5, sound: true, vibrate: false });
  const idle = initialTimer();
  assert.equal(adjustWorkMin(DEFAULT_SETTINGS, idle, 5).workMin, 30);
  assert.equal(adjustWorkMin({ ...DEFAULT_SETTINGS, workMin: WORK_MAX }, idle, 5).workMin, WORK_MAX);
  assert.equal(adjustBreakMin(DEFAULT_SETTINGS, idle, -10).breakMin, BREAK_MIN);
  const running = startWork(idle, DEFAULT_SETTINGS, 0, lesson);
  assert.equal(adjustWorkMin(DEFAULT_SETTINGS, running, 5).workMin, 25, "running session keeps its times");
});

test("tick advances by wall clock and records the work session exactly once (PO-O4/O6)", () => {
  const t0 = 1_700_000_000_000;
  const started = startWork(initialTimer(), DEFAULT_SETTINGS, t0, lesson);
  // Sleep past work + break: exactly one completed session, back to idle,
  // and only pendingDone — expiry never marks the lesson done itself.
  const after = tick(started, DEFAULT_SETTINGS, t0 + 31 * 60_000);
  assert.equal(after.completed.length, 1);
  assert.equal(after.completed[0].lessonId, "lesson-1");
  assert.equal(after.timer.phase, "idle");
  assert.equal(after.timer.pendingDoneLessonId, "lesson-1");
  // Mid-work tick completes nothing.
  const mid = tick(started, DEFAULT_SETTINGS, t0 + 10 * 60_000);
  assert.equal(mid.completed.length, 0);
  assert.equal(mid.timer.phase, "work");
});

test("pause/resume preserve remaining time; formatClock pads", () => {
  const t0 = 1_700_000_000_000;
  const started = startWork(initialTimer(), DEFAULT_SETTINGS, t0, lesson);
  const paused = pause(started, t0 + 5 * 60_000);
  assert.equal(paused.paused, true);
  const resumed = resume(paused, t0 + 60 * 60_000);
  assert.equal(resumed.endsAt, t0 + 60 * 60_000 + 20 * 60_000);
  assert.equal(formatClock(25 * 60_000), "25:00");
  assert.equal(formatClock(61_000), "01:01");
});

test("storage resets on corruption/wrong version and caps sessions (PO-O7)", () => {
  assert.deepEqual(parseStored("not json {"), defaultStored());
  assert.deepEqual(parseStored({ v: 99, enabled: true, settings: DEFAULT_SETTINGS, sessions: [] }), defaultStored());
  assert.deepEqual(parseStored(null), defaultStored());
  assert.deepEqual(parseStored({ v: 1, enabled: true, settings: { bad: true }, sessions: [] }), defaultStored());
  const ok = parseStored(JSON.stringify({ v: 1, enabled: true, settings: DEFAULT_SETTINGS, sessions: [{ lessonId: "a", endedAt: 1, workMin: 25 }] }));
  assert.equal(ok.enabled, true);
  assert.equal(ok.sessions.length, 1);
  let stored = defaultStored();
  for (let i = 0; i < MAX_SESSIONS + 10; i++) stored = appendSessions(stored, [{ lessonId: `l${i}`, endedAt: i, workMin: 25 }]);
  assert.equal(stored.sessions.length, MAX_SESSIONS);
});

test("pomodoro manifest is registered off by default (PO-O1/PO-O5)", async () => {
  const manifest = getFeatureManifest("pomodoro");
  assert.ok(manifest);
  assert.equal(manifest.storageNamespace, "kwantalk.pomodoro.v1");
  assert.equal(typeof manifest.loader, "function");
  // No localStorage in the node test env: enabledWhen must stay false so
  // the chunk is never requested while the toggle is off.
  assert.equal(await manifest.enabledWhen(), false);
});

import { clearPomodoroData, countSessionsFor } from "../../features/pomodoro/storage.ts";
import { createPomodoroController } from "../../features/pomodoro/controller.ts";

test("persisted timer round-trips and clear keeps enabled (ADR 0042 amended)", () => {
  const timer = startWork(initialTimer(), DEFAULT_SETTINGS, 1000, lesson);
  const stored = parseStored(JSON.stringify({ v: 1, enabled: true, settings: DEFAULT_SETTINGS, sessions: [{ lessonId: "lesson-1", endedAt: 1, workMin: 25 }, { lessonId: "other", endedAt: 2, workMin: 25 }], timer }));
  assert.equal(stored.timer.phase, "work");
  assert.equal(stored.timer.endsAt, 1000 + 25 * 60_000);
  assert.equal(stored.timer.lessonText, "Bài mẫu");
  assert.equal(countSessionsFor(stored, "lesson-1"), 1);
  assert.equal(countSessionsFor(stored, null), 0);
  const cleared = clearPomodoroData(stored);
  assert.equal(cleared.enabled, true);
  assert.equal(cleared.sessions.length, 0);
  assert.deepEqual(cleared.settings, DEFAULT_SETTINGS);
  assert.equal(cleared.timer.phase, "idle");
  // Corrupt timer falls back to idle, never throws.
  assert.equal(parseStored({ v: 1, enabled: true, settings: DEFAULT_SETTINGS, sessions: [], timer: { phase: "bogus" } }).timer, null);
});

test("controller restores after sleep past endsAt: exactly one session, phase advances", () => {
  const t0 = 1_700_000_000_000;
  const timer = startWork(initialTimer(), DEFAULT_SETTINGS, t0, lesson);
  let saved = { v: 1, enabled: true, settings: DEFAULT_SETTINGS, sessions: [], timer };
  const notices = [];
  const ports = {
    lesson: { selection: () => lesson, writeDone: () => ({ ok: true }) },
    clock: { now: () => t0 + 26 * 60_000, every: () => () => {} },
    storage: { get: () => saved, set: (v) => { saved = v; } },
    notify: (m) => notices.push(m),
  };
  const ctrl = createPomodoroController(ports);
  const snap = ctrl.snapshot();
  assert.equal(snap.stored.sessions.length, 1, "sleep past work records exactly one session");
  assert.equal(snap.timer.phase, "break");
  assert.equal(snap.timer.pendingDoneLessonId, "lesson-1");
  assert.ok(notices.length >= 1, "catch-up notify fired");
  ctrl.dispose();
});

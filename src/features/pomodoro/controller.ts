// App-level pomodoro controller (ADR 0042 amended): owns the timer +
// interval at host level so closing the panel (or leaving Settings) never
// kills a running session. The persisted timer snapshot restores the exact
// phase on reopen; a tick-on-restore catches up a sleep past `endsAt`
// (recording the work session exactly once, via the pure engine tick).

import type { PomodoroPorts } from "../../lib/features/ports";
import {
  adjustBreakMin, adjustWorkMin, initialTimer, pause as pauseTimer, progress,
  remainingMs as remainingMsOf, resetTimer, resume as resumeTimer, startWork, tick,
  type PomodoroSettings, type PomodoroTimer,
} from "./engine.ts";
import { appendSessions, clearPomodoroData, parseStored, type PomodoroStored } from "./storage.ts";

export interface PomodoroSnapshot { stored: PomodoroStored; timer: PomodoroTimer; }
export type PomodoroListener = (snap: PomodoroSnapshot) => void;

export interface PomodoroController {
  snapshot(): PomodoroSnapshot;
  subscribe(cb: PomodoroListener): () => void;
  start(): void;
  pause(): void;
  resume(): void;
  reset(): void;
  markDone(): boolean;
  updateSettings(next: PomodoroSettings): void;
  adjustWork(delta: number): void;
  adjustBreak(delta: number): void;
  clearData(): void;
  /** Stop interval; with resetTimer, also stop+reset the timer (toggle-off). */
  dispose(opts?: { resetTimer?: boolean }): void;
  remainingMs(now?: number): number;
  progress(now?: number): number;
}

function beep() {
  try {
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    void ctx.close();
  } catch { /* sound is best-effort */ }
}

export function createPomodoroController(ports: PomodoroPorts): PomodoroController {
  let stored: PomodoroStored = parseStored(ports.storage.get());
  let timer: PomodoroTimer = stored.timer ?? initialTimer();
  const listeners = new Set<PomodoroListener>();
  let disposed = false;

  function emit() {
    const snap = { stored, timer };
    for (const cb of listeners) cb(snap);
  }
  function persist() {
    stored = { ...stored, timer };
    ports.storage.set(stored);
    emit();
  }

  function runTick(now: number, opts?: { restored?: boolean }) {
    const result = tick(timer, stored.settings, now);
    const changed = result.timer !== timer || result.completed.length > 0;
    timer = result.timer;
    if (result.completed.length > 0) stored = appendSessions(stored, result.completed);
    if (changed) persist();
    if (result.finishedWork || result.finishedBreak) {
      if (stored.settings.sound) beep();
      if (stored.settings.vibrate) { try { navigator.vibrate?.(200); } catch { /* best-effort */ } }
      ports.notify(opts?.restored
        ? { vi: "Đã hết giờ tập trung.", en: "Focus time is up." }
        : { vi: "Hết giờ tập trung", en: "Focus time is up" });
    }
  }

  // Restore: catch up a sleep past endsAt exactly once before first paint.
  if (timer.phase !== "idle" && !timer.paused) runTick(ports.clock.now(), { restored: true });

  const off = ports.clock.every(1000, () => { if (!disposed) runTick(ports.clock.now()); });

  return {
    snapshot: () => ({ stored, timer }),
    subscribe(cb) { listeners.add(cb); cb({ stored, timer }); return () => { listeners.delete(cb); }; },
    start() {
      const selection = ports.lesson.selection();
      if (!selection) {
        ports.notify({ vi: "Hãy mở một bài trước khi bắt đầu.", en: "Open a lesson before starting." });
        return;
      }
      timer = startWork(timer, stored.settings, ports.clock.now(), selection);
      persist();
    },
    pause() { timer = pauseTimer(timer, ports.clock.now()); persist(); },
    resume() { timer = resumeTimer(timer, ports.clock.now()); persist(); },
    reset() { timer = resetTimer(); persist(); },
    markDone() {
      const lessonId = timer.pendingDoneLessonId;
      if (!lessonId) return false;
      const result = ports.lesson.writeDone(lessonId, true);
      if (!result.ok) {
        ports.notify({ vi: "Bài không còn tồn tại.", en: "That lesson no longer exists." });
        return false;
      }
      timer = { ...timer, pendingDoneLessonId: null };
      persist();
      ports.notify({ vi: "Đã ghi nhận hoàn thành.", en: "Marked done." });
      return true;
    },
    updateSettings(next) { stored = { ...stored, settings: next }; persist(); },
    adjustWork(delta) { stored = { ...stored, settings: adjustWorkMin(stored.settings, timer, delta) }; persist(); },
    adjustBreak(delta) { stored = { ...stored, settings: adjustBreakMin(stored.settings, timer, delta) }; persist(); },
    clearData() { stored = clearPomodoroData(stored); timer = stored.timer ?? initialTimer(); persist(); },
    dispose(opts) {
      disposed = true;
      off();
      if (opts?.resetTimer) { timer = resetTimer(); stored = { ...stored, timer }; try { ports.storage.set(stored); } catch { /* ignore */ } }
    },
    remainingMs(now = ports.clock.now()) { return remainingMsOf(timer, now); },
    progress(now = ports.clock.now()) { return progress(timer, stored.settings, now); },
  };
}

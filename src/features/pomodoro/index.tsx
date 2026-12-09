"use client";

// Pomodoro package panel (ADR 0042): a second opt-in feature package behind
// the registry. All host contact goes through PomodoroPorts; the pure
// engine/storage modules own cycle and persistence rules (PO-O4/O6/O7).
// Expiry creates only `pendingDoneLessonId` — the lesson is marked done
// solely when the learner presses the explicit mark-done button.

import { useEffect, useRef, useState, type ComponentType } from "react";
import type { PomodoroHandle, PomodoroModule, PomodoroPorts } from "../../lib/features/ports";
import {
  adjustBreakMin, adjustWorkMin, formatClock, initialTimer, pause, progress,
  remainingMs, resetTimer, resume, startWork, tick, STEP_MIN,
  type PomodoroSettings, type PomodoroTimer,
} from "./engine";
import { appendSessions, parseStored, type PomodoroStored } from "./storage";

type Lang = "vi" | "en";
const STR = {
  vi: {
    title: "Pomodoro", work: "Tập trung", break: "Nghỉ", idle: "Sẵn sàng",
    start: "Bắt đầu", pause: "Tạm dừng", resume: "Tiếp tục", reset: "Đặt lại",
    markDone: "Đánh dấu đã học xong", workMin: "Thời lượng tập trung (phút)",
    breakMin: "Thời lượng nghỉ (phút)", sound: "Âm thanh", vibrate: "Rung",
    noLesson: "Hãy mở một bài trước khi bắt đầu.", sessions: "Phiên đã hoàn thành",
    done: "Đã ghi nhận hoàn thành.", missing: "Bài không còn tồn tại.",
  },
  en: {
    title: "Pomodoro", work: "Focus", break: "Break", idle: "Ready",
    start: "Start", pause: "Pause", resume: "Resume", reset: "Reset",
    markDone: "Mark lesson done", workMin: "Focus minutes",
    breakMin: "Break minutes", sound: "Sound", vibrate: "Vibrate",
    noLesson: "Open a lesson before starting.", sessions: "Finished sessions",
    done: "Marked done.", missing: "That lesson no longer exists.",
  },
} as const;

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

export function createPomodoroPanel(ports: PomodoroPorts): ComponentType<{ lang: Lang }> {
  return function PomodoroPanel({ lang }: { lang: Lang }) {
    const t = STR[lang];
    const [stored, setStored] = useState<PomodoroStored>(() => parseStored(ports.storage.get()));
    const [timer, setTimer] = useState<PomodoroTimer>(initialTimer());
    const [, setNowTick] = useState(0);
    const storedRef = useRef(stored);
    storedRef.current = stored;
    const timerRef = useRef(timer);
    timerRef.current = timer;

    function persist(next: PomodoroStored) {
      storedRef.current = next;
      setStored(next);
      ports.storage.set(next);
    }

    useEffect(() => {
      const off = ports.clock.every(1000, () => {
        const now = ports.clock.now();
        const result = tick(timerRef.current, storedRef.current.settings, now);
        if (result.timer !== timerRef.current) {
          timerRef.current = result.timer;
          setTimer(result.timer);
        }
        if (result.completed.length > 0) {
          persist(appendSessions(storedRef.current, result.completed));
        }
        if (result.finishedWork || result.finishedBreak) {
          if (storedRef.current.settings.sound) beep();
          if (storedRef.current.settings.vibrate) { try { navigator.vibrate?.(200); } catch { /* best-effort */ } }
        }
        setNowTick((n) => n + 1);
      });
      return off;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ports]);

    const settings: PomodoroSettings = stored.settings;
    const now = ports.clock.now();
    const remaining = remainingMs(timer, now);
    const pct = Math.round(progress(timer, settings, now) * 100);

    function updateSettings(next: PomodoroSettings) {
      persist({ ...storedRef.current, settings: next });
    }

    function start() {
      const selection = ports.lesson.selection();
      if (!selection) {
        ports.notify({ vi: t.noLesson, en: STR.en.noLesson });
        return;
      }
      const next = startWork(timerRef.current, settings, ports.clock.now(), selection);
      timerRef.current = next;
      setTimer(next);
    }

    function markDone() {
      const lessonId = timer.pendingDoneLessonId;
      if (!lessonId) return;
      const result = ports.lesson.writeDone(lessonId, true);
      if (!result.ok) {
        ports.notify({ vi: t.missing, en: STR.en.missing });
        return;
      }
      const next = { ...timerRef.current, pendingDoneLessonId: null };
      timerRef.current = next;
      setTimer(next);
      ports.notify({ vi: t.done, en: STR.en.done });
    }

    const phaseLabel = timer.phase === "work" ? t.work : timer.phase === "break" ? t.break : t.idle;

    return (
      <div data-testid="pomodoro-panel">
        <div className="setting-row">
          <div className="label-group">
            <span className="row-title">{t.title}</span>
            <span className="row-desc">{phaseLabel}{timer.lessonText ? ` · ${timer.lessonText}` : ""}</span>
          </div>
          <span aria-live="polite" data-testid="pomodoro-clock">{formatClock(timer.phase === "idle" ? settings.workMin * 60_000 : remaining)}</span>
        </div>
        <div style={{ height: 8, borderRadius: 999, background: "var(--chip)", overflow: "hidden" }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${pct}%`, height: "100%", background: "var(--green)" }} />
        </div>
        <div className="pomodoro-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {timer.phase === "idle" && <button type="button" className="btn" data-testid="pomodoro-start" onClick={start}>{t.start}</button>}
          {timer.phase !== "idle" && !timer.paused && (
            <button type="button" className="btn" data-testid="pomodoro-pause" onClick={() => { const n = pause(timerRef.current, ports.clock.now()); timerRef.current = n; setTimer(n); }}>{t.pause}</button>
          )}
          {timer.paused && (
            <button type="button" className="btn" data-testid="pomodoro-resume" onClick={() => { const n = resume(timerRef.current, ports.clock.now()); timerRef.current = n; setTimer(n); }}>{t.resume}</button>
          )}
          {timer.phase !== "idle" && (
            <button type="button" className="btn" data-testid="pomodoro-reset" onClick={() => { timerRef.current = resetTimer(); setTimer(resetTimer()); }}>{t.reset}</button>
          )}
          {timer.pendingDoneLessonId && (
            <button type="button" className="btn" data-testid="pomodoro-mark-done" onClick={markDone}>{t.markDone}</button>
          )}
        </div>
        <div className="setting-row">
          <span className="row-title">{t.workMin}: {settings.workMin}</span>
          <span>
            <button type="button" className="btn" data-testid="pomodoro-work-minus" aria-label={`${t.workMin} -`} onClick={() => updateSettings(adjustWorkMin(settings, timer, -STEP_MIN))}>−</button>{" "}
            <button type="button" className="btn" data-testid="pomodoro-work-plus" aria-label={`${t.workMin} +`} onClick={() => updateSettings(adjustWorkMin(settings, timer, STEP_MIN))}>+</button>
          </span>
        </div>
        <div className="setting-row">
          <span className="row-title">{t.breakMin}: {settings.breakMin}</span>
          <span>
            <button type="button" className="btn" data-testid="pomodoro-break-minus" aria-label={`${t.breakMin} -`} onClick={() => updateSettings(adjustBreakMin(settings, timer, -STEP_MIN))}>−</button>{" "}
            <button type="button" className="btn" data-testid="pomodoro-break-plus" aria-label={`${t.breakMin} +`} onClick={() => updateSettings(adjustBreakMin(settings, timer, STEP_MIN))}>+</button>
          </span>
        </div>
        <div className="setting-row">
          <label htmlFor="pomodoro-sound">{t.sound}</label>
          <input id="pomodoro-sound" className="switch-input" type="checkbox" role="switch" aria-checked={settings.sound} checked={settings.sound} onChange={(e) => updateSettings({ ...settings, sound: e.target.checked })} />
        </div>
        <div className="setting-row">
          <label htmlFor="pomodoro-vibrate">{t.vibrate}</label>
          <input id="pomodoro-vibrate" className="switch-input" type="checkbox" role="switch" aria-checked={settings.vibrate} checked={settings.vibrate} onChange={(e) => updateSettings({ ...settings, vibrate: e.target.checked })} />
        </div>
        <p className="section-sub" data-testid="pomodoro-sessions">{t.sessions}: {stored.sessions.length}</p>
      </div>
    );
  };
}

const pomodoroModule: PomodoroModule = {
  Panel: null,
  create(): PomodoroHandle {
    // The panel is a React component created per-port-set by the host via
    // `createPomodoroPanel`; the handle only exists for registry symmetry.
    return { dispose() { /* panel owns its timer subscription */ } };
  },
};

export { appendSessions, defaultStored, parseStored, POMODORO_STORAGE_KEY, POMODORO_STORAGE_VERSION, MAX_SESSIONS } from "./storage";
export { createPomodoroPanel as createPanel };
export default pomodoroModule;

"use client";

// Pomodoro package panel (ADR 0042, amended): renders the shared app-level
// controller (host-owned, survives panel close). Settings is one entrance;
// the floating chip / lesson-screen sheet use the very same controller.
// Expiry creates only `pendingDoneLessonId` — never marks done itself.

import { useEffect, useMemo, useState, type ComponentType } from "react";
import type { PomodoroHandle, PomodoroModule, PomodoroPorts } from "../../lib/features/ports";
import { formatClock, STEP_MIN } from "./engine";
import { countSessionsFor } from "./storage";
import { createPomodoroController, type PomodoroController, type PomodoroSnapshot } from "./controller";

type Lang = "vi" | "en";
const STR = {
  vi: {
    title: "Hẹn giờ tập trung", work: "Đang tập trung", break: "Đang nghỉ", idle: "Chưa chạy",
    start: "Bắt đầu", pause: "Tạm dừng", resume: "Tiếp tục", reset: "Đặt lại",
    markDone: "Đánh dấu đã xong", workMin: "Phút làm", breakMin: "Phút nghỉ",
    sound: "Chuông khi hết giờ", vibrate: "Rung khi hết giờ",
    sessions: "Phiên tập trung đã hoàn thành",
    clear: "Xoá dữ liệu hẹn giờ", clearQ: "Xoá hết cài đặt hẹn giờ và phiên đã ghi?",
    clearYes: "Xoá", cancel: "Huỷ",
  },
  en: {
    title: "Focus timer", work: "Focusing", break: "On a break", idle: "Not running",
    start: "Start", pause: "Pause", resume: "Resume", reset: "Reset",
    markDone: "Mark done", workMin: "Work minutes", breakMin: "Break minutes",
    sound: "Chime when time is up", vibrate: "Vibrate when time is up",
    sessions: "Focus sessions completed for this lesson",
    clear: "Clear timer data", clearQ: "Clear all timer settings and recorded sessions?",
    clearYes: "Clear", cancel: "Cancel",
  },
} as const;

export function createPomodoroPanel(ports: PomodoroPorts): ComponentType<{ lang: Lang; controller?: PomodoroController }> {
  return function PomodoroPanel({ lang, controller: given }: { lang: Lang; controller?: PomodoroController }) {
    const t = STR[lang];
    // Fallback owns a private controller only when the host did not supply
    // the shared app-level one (direct embedding/tests).
    const own = useMemo(() => (given ? null : createPomodoroController(ports)), [given, ports]);
    const controller = given ?? own!;
    const [snap, setSnap] = useState<PomodoroSnapshot>(() => controller.snapshot());
    const [, setNowTick] = useState(0);
    const [confirmClear, setConfirmClear] = useState(false);

    useEffect(() => controller.subscribe((s) => { setSnap(s); }), [controller]);
    useEffect(() => {
      const id = window.setInterval(() => setNowTick((n) => n + 1), 250);
      return () => window.clearInterval(id);
    }, []);
    useEffect(() => () => { own?.dispose(); }, [own]);

    const { stored, timer } = snap;
    const settings = stored.settings;
    const remaining = controller.remainingMs();
    const pct = Math.round(controller.progress() * 100);
    const phaseLabel = timer.phase === "work" ? t.work : timer.phase === "break" ? t.break : t.idle;
    const selId = timer.lessonId ?? ports?.lesson?.selection?.()?.id ?? null;
    const idle = timer.phase === "idle";

    return (
      <div data-testid="pomodoro-panel" className="pomodoro-panel">
        <div className="pomodoro-head">
          <span className="row-title">{t.title}</span>
          <span className="row-desc" data-testid="pomodoro-phase">{phaseLabel}{timer.lessonText ? ` · ${timer.lessonText}` : ""}</span>
        </div>
        <div className="pomodoro-clock" aria-live="polite" data-testid="pomodoro-clock">
          {formatClock(idle ? settings.workMin * 60_000 : remaining)}
        </div>
        <div className="pomodoro-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${pct}%` }} />
        </div>
        <div className="pomodoro-actions">
          {idle && (
            <button type="button" className="btn pomodoro-main" data-testid="pomodoro-start" onClick={() => controller.start()}>
              <span aria-hidden="true">▶</span> {t.start}
            </button>
          )}
          {timer.phase !== "idle" && !timer.paused && (
            <button type="button" className="btn" data-testid="pomodoro-pause" onClick={() => controller.pause()}>{t.pause}</button>
          )}
          {timer.paused && (
            <button type="button" className="btn" data-testid="pomodoro-resume" onClick={() => controller.resume()}>{t.resume}</button>
          )}
          {timer.phase !== "idle" && (
            <button type="button" className="btn" data-testid="pomodoro-reset" onClick={() => controller.reset()}>{t.reset}</button>
          )}
          {timer.pendingDoneLessonId && (
            <button type="button" className="btn" data-testid="pomodoro-mark-done" onClick={() => controller.markDone()}>{t.markDone}</button>
          )}
        </div>
        {idle && (
          <>
            <div className="setting-row">
              <span className="row-title">{t.workMin}: {settings.workMin}</span>
              <span>
                <button type="button" className="btn" data-testid="pomodoro-work-minus" aria-label={`${t.workMin} -`} onClick={() => controller.adjustWork(-STEP_MIN)}>−</button>{" "}
                <button type="button" className="btn" data-testid="pomodoro-work-plus" aria-label={`${t.workMin} +`} onClick={() => controller.adjustWork(STEP_MIN)}>+</button>
              </span>
            </div>
            <div className="setting-row">
              <span className="row-title">{t.breakMin}: {settings.breakMin}</span>
              <span>
                <button type="button" className="btn" data-testid="pomodoro-break-minus" aria-label={`${t.breakMin} -`} onClick={() => controller.adjustBreak(-STEP_MIN)}>−</button>{" "}
                <button type="button" className="btn" data-testid="pomodoro-break-plus" aria-label={`${t.breakMin} +`} onClick={() => controller.adjustBreak(STEP_MIN)}>+</button>
              </span>
            </div>
          </>
        )}
        <div className="setting-row">
          <label htmlFor="pomodoro-sound">{t.sound}</label>
          <input id="pomodoro-sound" className="switch-input" type="checkbox" role="switch" aria-checked={settings.sound} checked={settings.sound} onChange={(e) => controller.updateSettings({ ...settings, sound: e.target.checked })} />
        </div>
        <div className="setting-row">
          <label htmlFor="pomodoro-vibrate">{t.vibrate}</label>
          <input id="pomodoro-vibrate" className="switch-input" type="checkbox" role="switch" aria-checked={settings.vibrate} checked={settings.vibrate} onChange={(e) => controller.updateSettings({ ...settings, vibrate: e.target.checked })} />
        </div>
        <p className="section-sub" data-testid="pomodoro-sessions">{t.sessions}: {countSessionsFor(stored, selId)}</p>
        {!confirmClear ? (
          <button type="button" className="btn" data-testid="pomodoro-clear" onClick={() => setConfirmClear(true)}>{t.clear}</button>
        ) : (
          <div className="pomodoro-clear-confirm" role="alertdialog" aria-label={t.clearQ}>
            <span>{t.clearQ}</span>
            <span>
              <button type="button" className="btn" data-testid="pomodoro-clear-confirm" onClick={() => { controller.clearData(); setConfirmClear(false); }}>{t.clearYes}</button>{" "}
              <button type="button" className="btn" data-testid="pomodoro-clear-cancel" onClick={() => setConfirmClear(false)}>{t.cancel}</button>
            </span>
          </div>
        )}
      </div>
    );
  };
}

const pomodoroModule: PomodoroModule = {
  Panel: null,
  create(): PomodoroHandle {
    return { dispose() { /* panel owns its controller subscription */ } };
  },
};

export { appendSessions, clearPomodoroData, countSessionsFor, defaultStored, parseStored, POMODORO_STORAGE_KEY, POMODORO_STORAGE_VERSION, MAX_SESSIONS } from "./storage";
export { createPomodoroController } from "./controller";
export type { PomodoroController } from "./controller";
export { createPomodoroPanel as createPanel };
export default pomodoroModule;

"use client";

// App-level Pomodoro host (ADR 0042 amended): owns the single controller for
// the whole app — chip + lesson-screen sheet + Settings panel all share it,
// so the timer lives past panel close / navigation. Loads the feature chunk
// only while the host toggle is on (PO-O5 lazy rule preserved).

import { createContext, useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useLessons } from "./providers";
import { POMODORO_EVENT, POMODORO_KEY, readPomodoroEnabled } from "@/lib/features/pomodoro-config";
import { getFeatureManifest } from "@/lib/features/registry";
import type { PomodoroPorts } from "@/lib/features/ports";
import type { PomodoroController } from "@/features/pomodoro/controller";
import { formatClock } from "@/features/pomodoro/engine";
import { t, tx } from "@/lib/i18n";

const PomodoroCtx = createContext<PomodoroController | null>(null);
export function usePomodoroController(): PomodoroController | null { return useContext(PomodoroCtx); }
const PomodoroOpenCtx = createContext<(() => void) | null>(null);
export function usePomodoroOpen(): (() => void) | null { return useContext(PomodoroOpenCtx); }

type PanelComp = ComponentType<{ lang: "vi" | "en"; controller?: PomodoroController }>;

export function PomodoroHost({ children }: { children: ReactNode }) {
  const { store, activeId, patchLesson, setNotice, uiLang, sheetOpen } = useLessons();
  const [enabled, setEnabled] = useState(false);
  const [controller, setController] = useState<PomodoroController | null>(null);
  const [Panel, setPanel] = useState<PanelComp | null>(null);
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  const storeRef = useRef(store);
  const activeRef = useRef(activeId);
  const uiLangRef = useRef(uiLang);
  useEffect(() => { storeRef.current = store; }, [store]);
  useEffect(() => { activeRef.current = activeId; }, [activeId]);
  useEffect(() => { uiLangRef.current = uiLang; }, [uiLang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved toggle once on client
    setEnabled(readPomodoroEnabled());
    const onEvent = () => setEnabled(readPomodoroEnabled());
    window.addEventListener(POMODORO_EVENT, onEvent);
    return () => window.removeEventListener(POMODORO_EVENT, onEvent);
  }, []);

  useEffect(() => {
    if (!enabled) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear panel on toggle off
      setPanel(null);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- dispose controller on toggle off
      setController((prev) => { prev?.dispose({ resetTimer: true }); return null; });
      setOpen(false);
      return;
    }
    let alive = true;
    let ctrl: PomodoroController | null = null;
    const manifest = getFeatureManifest("pomodoro");
    void manifest?.loader().then(async (mod) => {
      if (!alive) return;
      const pkg = mod as unknown as {
        createPomodoroController: (p: PomodoroPorts) => PomodoroController;
        createPanel: (p: PomodoroPorts) => PanelComp;
      };
      const ports: PomodoroPorts = {
        lesson: {
          selection: () => {
            const lesson = storeRef.current.lessons.find((i) => i.id === activeRef.current);
            return lesson ? { id: lesson.id, text: lesson.title } : null;
          },
          writeDone: (lessonId, done) => {
            const exists = storeRef.current.lessons.some((i) => i.id === lessonId);
            if (!exists) return { ok: false as const, reason: "missing" as const };
            patchLesson(lessonId, (i) => ({ ...i, completed: done }));
            return { ok: true as const };
          },
        },
        clock: { now: () => Date.now(), every: (ms, cb) => { const id = window.setInterval(cb, ms); return () => window.clearInterval(id); } },
        storage: {
          get: () => { try { const raw = localStorage.getItem(POMODORO_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; } },
          set: (v) => { try { localStorage.setItem(POMODORO_KEY, JSON.stringify(v)); } catch { /* ignore */ } },
        },
        notify: (m) => setNotice(m[uiLangRef.current]),
      };
      ctrl = pkg.createPomodoroController(ports);
      if (!alive) { ctrl.dispose({ resetTimer: true }); return; }
      setController(ctrl);
      setPanel(() => pkg.createPanel(ports));
    });
    return () => { alive = false; ctrl?.dispose({ resetTimer: true }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  useEffect(() => {
    if (!controller) return;
    const off = controller.subscribe(() => setTick((n) => n + 1));
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => { off(); window.clearInterval(id); };
  }, [controller]);

  const timer = controller?.snapshot().timer;
  const running = Boolean(timer && timer.phase !== "idle");
  // ADR 0076: chip label says "focus" (incl. while running) so it cannot be
  // confused with the sleep-timer chip (🌙 "Hẹn giờ: …", player.sleepChip).
  const chipText = running
    ? tx(uiLang, "player.pomodoroChipRunning", { time: formatClock(controller!.remainingMs()) })
    : t(uiLang, "player.pomodoroChipIdle");
  const chipAria = running
    ? tx(uiLang, "player.pomodoroAriaRunning", { time: formatClock(controller!.remainingMs()) })
    : chipText;
  const hasLesson = Boolean(activeId);
  const showEntry = Boolean(controller && Panel && sheetOpen && (running || hasLesson)); // ADR 0178: full player only, never beside the mini-player

  return (
    <PomodoroCtx.Provider value={controller}><PomodoroOpenCtx.Provider value={() => setOpen(true)}>
      {children}
      {showEntry && !open && (
        <button
          type="button"
          className="chip pomodoro-fab"
          data-testid={running ? "pomodoro-chip" : "pomodoro-open"}
          aria-label={chipAria}
          onClick={() => setOpen(true)}
        >
          {"⏱ "}{chipText}
        </button>
      )}
      {open && Panel && controller && (
        <div className="pomodoro-sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="pomodoro-sheet" role="dialog" aria-modal="true" aria-label={uiLang === "vi" ? "Hẹn giờ tập trung" : "Focus timer"} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="icon-btn pomodoro-sheet-close" data-testid="pomodoro-close" aria-label={uiLang === "vi" ? "Đóng" : "Close"} onClick={() => setOpen(false)}>×</button>
            <Panel lang={uiLang} controller={controller} />
          </div>
        </div>
      )}
    </PomodoroOpenCtx.Provider></PomodoroCtx.Provider>
  );
}

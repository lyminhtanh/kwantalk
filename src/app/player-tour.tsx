"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { t, type TKey, type UiLang } from "@/lib/i18n";
import type { PlayerTourState, TourEvent, TourStep } from "@/lib/guide/flow/player-tour";
import { consumeTourReplay, markTourSeen, PLAYER_TOUR_REPLAY_EVENT, tourSeen } from "@/lib/guide/flow/player-tour-storage";

/**
 * First-run coachmarks for the player stage (novice PO finding #1 follow-up).
 * The tour graph module (LangGraph.js, `@langchain/langgraph/web`) loads
 * lazily on first show — mirroring how the guide flows load — so it never
 * lands in the initial bundle. The stable player UI underneath is unchanged;
 * dismissing (Bỏ qua/Xong) only sets the seen flag and the tour never returns
 * unless replayed from Cài đặt phát or the trợ lý chip.
 */

const STEP_COPY: Record<string, { title: TKey; body: TKey; target: string }> = {
  listen: { title: "player.tourListenTitle", body: "player.tourListenBody", target: ".player-stage .play-fab, .player-stage [data-testid='stage-replay-sentence']" },
  speak: { title: "player.tourSpeakTitle", body: "player.tourSpeakBody", target: ".player-stage [data-testid='stage-replay-sentence']" },
  settings: { title: "player.tourSettingsTitle", body: "player.tourSettingsBody", target: ".player-stage [data-testid='stage-settings']" },
};

const TOUR_CLASS = "tour-target-highlight";

export function PlayerTour({ uiLang, active }: { uiLang: UiLang; active: boolean }) {
  const [state, setState] = useState<PlayerTourState>({ v: 1, step: "idle", history: [] });
  const runRef = useRef<((state: PlayerTourState, event: TourEvent) => Promise<PlayerTourState>) | null>(null);

  const send = useCallback(async (event: TourEvent) => {
    runRef.current ??= (await import("@/lib/guide/flow/player-tour")).runPlayerTour;
    setState((prev) => {
      void runRef.current!(prev, event).then((next) => {
        setState(next);
        if (next.step === "done" || next.step === "skipped") markTourSeen();
      });
      return prev;
    });
  }, []);

  // First run (no seen flag) or a pending replay request → start at step 1.
  // Auto-start only once per mount: `active` also flips false while the
  // Cài đặt phát sheet is open (one overlay at a time, audit C issue 3), and
  // returning must resume the current step, not restart the tour.
  const startedRef = useRef(false);
  useEffect(() => {
    if (!active) return;
    // A replay requested while this card was hidden (settings closing) or
    // before mount is consumed here; the live event listener below covers
    // the already-visible case.
    if (consumeTourReplay()) { startedRef.current = true; void send({ type: "REPLAY" }); return; }
    if (startedRef.current) return;
    startedRef.current = true;
    if (!tourSeen()) void send({ type: "START" });
  }, [active, send]);

  // Replay tapped while the stage is already open (settings panel / chatbot).
  useEffect(() => {
    if (!active) return;
    const onReplay = () => void send({ type: "REPLAY" });
    window.addEventListener(PLAYER_TOUR_REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(PLAYER_TOUR_REPLAY_EVENT, onReplay);
  }, [active, send]);

  const step: TourStep = state.step;
  const copy = STEP_COPY[step];

  // Ring the control the current step explains; always clean up afterwards.
  useEffect(() => {
    if (!copy) return;
    const el = document.querySelector(copy.target);
    el?.classList.add(TOUR_CLASS);
    return () => el?.classList.remove(TOUR_CLASS);
  }, [copy, step]);

  if (!active || !copy) return null;
  const isLast = step === "settings";

  return (
    <div className="player-tour-card" data-testid="player-tour" role="region" aria-label={t(uiLang, copy.title)}>
      <p className="player-tour-title">{t(uiLang, copy.title)}</p>
      <p className="player-tour-body">{t(uiLang, copy.body)}</p>
      <div className="player-tour-actions">
        <button type="button" className="chip" data-testid="player-tour-skip" onClick={() => void send({ type: "SKIP" })}>{t(uiLang, "player.tourSkip")}</button>
        <span className="player-tour-nav">
          {step !== "listen" && (
            <button type="button" className="chip" data-testid="player-tour-back" onClick={() => void send({ type: "BACK" })}>{t(uiLang, "player.tourBack")}</button>
          )}
          {isLast ? (
            <button type="button" className="btn primary player-tour-done" data-testid="player-tour-done" onClick={() => void send({ type: "DONE" })}>{t(uiLang, "player.tourDone")}</button>
          ) : (
            <button type="button" className="btn primary player-tour-next" data-testid="player-tour-next" onClick={() => void send({ type: "NEXT" })}>{t(uiLang, "player.tourNext")}</button>
          )}
        </span>
      </div>
    </div>
  );
}

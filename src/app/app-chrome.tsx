"use client";

import { Icon } from "./icon-set";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, memo, useEffect, useRef, useState } from "react";
import { useOnline } from "@/lib/online";
import { langLabel, lessonLangPair, neighbourPauseScale, pauseMs as pauseMsForText, PAUSE_PRESETS } from "@/lib/lessons";
import { t, tx, type TKey, type UiLang } from "@/lib/i18n";
import { PlayerTour } from "./player-tour";
import { requestTourReplay } from "@/lib/guide/flow/player-tour-storage";
import { PomodoroHost } from "./pomodoro-host";
import { SegmentedRadio } from "./segmented-radio";
import { HighlightedText, SpeakingNotes, SentenceVisual } from "./sentence-rich";
import { useDialogFocus } from "./use-dialog-focus";
import { GRADE_WINDOW_MS, RATES, useLessons, type SleepTimerOption } from "./providers";
import dynamic from "next/dynamic";
import { dueCount } from "@/lib/review-schedule";
import { BRAND_NAME } from "@/lib/brand";

const LEVEL_LABEL: Record<string, TKey> = { correct: "level.correct", close: "level.close", wrong: "level.wrong", silent: "level.silent" };

function SpeakingFeedback({ lessonId, index }: { lessonId: string; index: number }) {
  const { store, attempt, summary, speaking, micFailure, retryMic, uiLang } = useLessons();
  const [retrying, setRetrying] = useState(false);
  const lesson = store.lessons.find((item) => item.id === lessonId);
  const pair = lesson?.pairs[index];
  if (!lesson || !pair) return null;
  const shown = attempt && attempt.lessonId === lessonId && attempt.pairIndex === index ? attempt.result : null;
  const micFailed = micFailure && micFailure.lessonId === lessonId && micFailure.pairIndex === index ? micFailure : null;
  if (speaking === "off" && !summary && !pair.stats && !shown && !micFailed) return null;
  return (
    <div className="speaking" data-testid="speaking-feedback">
      {lesson.completed && summary && <p className="speaking-summary" data-testid="speaking-summary">{tx(uiLang, "player.speakingSummary", { correct: summary.correct, total: summary.total })}</p>}
      {micFailed && (
        <div data-testid="mic-failure-feedback">
          <p className="speaking-level mic-error" role="status">{t(uiLang, "player.micError")}</p>
          <p className="hint">{t(uiLang, "player.micErrorHint")}</p>
          <button
            type="button"
            className="btn mic-retry"
            data-testid="mic-retry"
            disabled={retrying || speaking !== "off"}
            onClick={() => { setRetrying(true); void retryMic().finally(() => setRetrying(false)); }}
          >{t(uiLang, "player.retryMic")}</button>
        </div>
      )}
      {shown && (
        <>
          <p className={`speaking-level ${shown.level}`}>{t(uiLang, LEVEL_LABEL[shown.level])}</p>
          {shown.level === "silent" && <p className="hint" data-testid="silent-hint">{t(uiLang, "player.silentHint")}</p>}
          {shown.level !== "silent" && <p>{tx(uiLang, "player.machineHeard", { heard: shown.heard })}</p>}
          <p className="speaking-words" aria-label={t(uiLang, "player.correctWordsAria")}>
            {shown.marks.map((mark, position) => <span key={position} className={mark.ok ? "ok" : "miss"}>{mark.word} </span>)}
          </p>
        </>
      )}
      {pair.stats && <p className="hint">{tx(uiLang, "player.bestStats", { pct: Math.round(pair.stats.best * 100), attempts: pair.stats.attempts })}</p>}
    </div>
  );
}

// ADR 0141: the countdown drives its ring and seconds text through refs, not
// React state — a 200ms setState re-rendered this subtree (and, via the giant
// lessons context subscription, on every provider change) while the learner
// was speaking, which reads as jank on heavy Chromium forks like Comet.
// The tick only writes to the DOM when the displayed second changes; the
// ring offset is a direct style write. Deadline extensions still arrive as
// new props and re-render the (memoized) component.
// Audit B #1: same ref-driven pattern as SpeakCountdown, rendered as a
// shrinking bar + seconds label on the grade row so the deadline is visible
// without re-rendering the stage every tick.
const GradeCountdown = memo(function GradeCountdown({ startedAt, deadlineAt, uiLang }: { startedAt: number; deadlineAt: number; uiLang: UiLang }) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const secondsRef = useRef<HTMLSpanElement | null>(null);
  const shownSeconds = useRef(-1);
  useEffect(() => {
    const windowTotal = deadlineAt - startedAt;
    const paint = () => {
      const now = Date.now();
      const remaining = windowTotal <= 0 ? 0 : Math.min(1, Math.max(0, (deadlineAt - now) / windowTotal));
      if (barRef.current) barRef.current.style.transform = `scaleX(${remaining})`;
      const seconds = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
      if (seconds !== shownSeconds.current && secondsRef.current) {
        shownSeconds.current = seconds;
        secondsRef.current.textContent = tx(uiLang, "player.secondsLeft", { n: seconds });
      }
    };
    paint();
    const id = window.setInterval(paint, 200);
    return () => window.clearInterval(id);
  }, [startedAt, deadlineAt, uiLang]);
  const [initialSeconds] = useState(() => Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000)));
  return (
    <div className="grade-countdown" data-testid="grade-countdown">
      <div className="grade-countdown-track" aria-hidden="true"><div ref={barRef} className="grade-countdown-bar" /></div>
      <span ref={secondsRef} className="grade-countdown-seconds" data-testid="grade-seconds-left" role="status">{tx(uiLang, "player.secondsLeft", { n: initialSeconds })}</span>
    </div>
  );
});

const SpeakCountdown = memo(function SpeakCountdown({ startedAt, deadlineAt, ringKey, uiLang }: { startedAt: number; deadlineAt: number; ringKey: string; uiLang: UiLang }) {
  const ringRef = useRef<SVGCircleElement | null>(null);
  const secondsRef = useRef<HTMLParagraphElement | null>(null);
  const shownSeconds = useRef(-1);
  useEffect(() => {
    const windowTotal = deadlineAt - startedAt;
    const paint = () => {
      const now = Date.now();
      const remaining = windowTotal <= 0 ? 0 : Math.min(1, Math.max(0, (deadlineAt - now) / windowTotal));
      if (ringRef.current) ringRef.current.style.strokeDashoffset = String(327 * (1 - remaining));
      const seconds = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
      if (seconds !== shownSeconds.current && secondsRef.current) {
        shownSeconds.current = seconds;
        secondsRef.current.textContent = tx(uiLang, "player.secondsLeft", { n: seconds });
      }
    };
    paint();
    const id = window.setInterval(paint, 200);
    return () => window.clearInterval(id);
  }, [startedAt, deadlineAt, uiLang]);
  const [initialSeconds] = useState(() => Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000)));
  return (
    <div className="countdown-wrap">
      <svg key={ringKey} className="countdown-ring" viewBox="0 0 120 120" aria-hidden="true">
        <circle className="trk" cx="60" cy="60" r="52" />
        <circle ref={ringRef} className="prg prg-driven" cx="60" cy="60" r="52" style={{ strokeDashoffset: 327 }} />
      </svg>
      <p ref={secondsRef} className="countdown-seconds" data-testid="speak-seconds-left" role="status">{tx(uiLang, "player.secondsLeft", { n: initialSeconds })}</p>
    </div>
  );
});

// Sentence seek (ADR 0049): TTS has no time axis, so the slider steps by sentence
// index and commits through goTo() on release — landing at that sentence's start,
// exactly like tapping prev/next. While dragging it only previews "Câu n/total".
function SentenceSeek({ index, total, disabled, onSeek, testId }: { index: number; total: number; disabled?: boolean; onSeek: (index: number) => void; testId?: string }) {
  const { uiLang } = useLessons();
  const [preview, setPreview] = useState<number | null>(null);
  // r7 A-desktop #2: pointer release fires before `change`; committing on
  // pointer-up makes the target sentence land in the same frame instead of
  // waiting for the change event (which the preview-clear used to swallow).
  const committedRef = useRef<{ value: number; at: number } | null>(null);
  const commit = (value: number) => { committedRef.current = { value, at: Date.now() }; setPreview(null); onSeek(value - 1); };
  if (total <= 0) return null;
  const shown = preview ?? index;
  return (
    <div className="sentence-seek">
      <input
        type="range"
        className="sentence-seek-input"
        data-testid={testId}
        aria-label={t(uiLang, "player.seekLabel")}
        aria-valuetext={tx(uiLang, "media.detail", { n: shown + 1, total })}
        min={1}
        max={total}
        step={1}
        value={shown + 1}
        disabled={disabled}
        onInput={(event) => setPreview(Number(event.currentTarget.value) - 1)}
        onPointerUp={(event) => commit(Number(event.currentTarget.value))}
        onChange={(event) => { const v = Number(event.currentTarget.value); const c = committedRef.current; if (c && c.value === v && Date.now() - c.at < 500) return; commit(v); }}
      />
    </div>
  );
}

// ADR 0052: visible rate label leads with the plain word (Chậm/Vừa/Nhanh)
// and keeps the small × value behind it for media-habituated users. The
// RATES cycle itself (0.75/1/1.25 in providers.tsx) is unchanged.
const RATE_WORDS: Record<number, TKey> = { 0.75: "player.rateSlow", 1: "player.rateNormal", 1.25: "player.rateFast" };
function rateLabel(uiLang: UiLang, rate: number) {
  // R6 (R5 point 1): a bare "1×" meant nothing to a first-time reader — the
  // chip now carries its plain word ("1× · Vừa" / "1× · Normal") on its face,
  // matching the picker options (rateOptionLabel). aria-label stays player.rateLabel.
  return `${rate}× · ${t(uiLang, RATE_WORDS[rate] ?? "player.rateNormal")}`;
}
function rateOptionLabel(uiLang: UiLang, rate: number) {
  return `${rate}× (${t(uiLang, RATE_WORDS[rate] ?? "player.rateNormal")})`;
}

// ADR 0061: visible sleep-timer status on the stage with an immediate cancel.
// The mini gets no new button (it already wraps to the 390px token floor);
// the status here is the at-a-glance proof a timer is armed.
function SleepTimerStatus() {
  const { sleepTimer, sleepEndsAt, setSleepTimer, uiLang } = useLessons();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (sleepTimer === "off" || sleepTimer === "sentence-end") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer]);
  if (sleepTimer === "off") return null;
  const remaining = sleepEndsAt === null ? 0 : Math.max(0, Math.ceil((sleepEndsAt - now) / 1000));
  const mm = Math.floor(remaining / 60);
  const ss = String(remaining % 60).padStart(2, "0");
  const text = sleepTimer === "sentence-end"
    ? t(uiLang, "player.sleepStatusSentence")
    : tx(uiLang, "player.sleepStatus", { time: `${mm}:${ss}` });
  return (
    <div className="sleep-status" data-testid="sleep-status" role="status">
      <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon name="moon" size={16} />{text}</span>
      <button type="button" className="chip" data-testid="sleep-cancel" aria-label={t(uiLang, "player.sleepCancel")} onClick={() => setSleepTimer("off")}>{t(uiLang, "player.sleepCancel")}</button>
    </div>
  );
}


const SpeakingSettingsGroup = dynamic(() => import("./speaking-settings-group").then((m) => m.SpeakingSettingsGroup), { ssr: false });
// Lazy: the assistant chunk loads after first paint so home stays under the perf gate (audit B-mobile, budget 283776 B).
const GuideChat = dynamic(() => import("./guide-chat").then((m) => m.GuideChat), { ssr: false });

// ADR 0168: the Repeat (loop) chip opens a scope popover instead of toggling
// directly — [repeat this sentence] / [repeat whole lesson|session] (+ stop
// when on). Reuses the sleep/rate picker pattern (>=48px token options);
// Esc/outside tap closes unchanged. Stage and mini share this control.
function RepeatScopeButton({ testIdPrefix, open, onToggleOpen }: { testIdPrefix: "stage" | "mini"; open: boolean; onToggleOpen: () => void }) {
  const { loopCurrent, loopScope, lastLoopScope, setLoopScope, playSession, uiLang } = useLessons();
  const isSubset = Boolean(playSession && playSession.kind !== "lesson");
  const onLabelKey = loopScope === "list" ? (isSubset ? "player.loopVisibleOnSession" : "player.loopVisibleOnList") : "player.loopVisibleOn";
  const visible = loopCurrent ? t(uiLang, onLabelKey) : t(uiLang, testIdPrefix === "mini" ? "player.repeatOff" : "player.repeatScopeLabel"); // R4: stage label explains scope; mini keeps short label to avoid wrapping (ADR 0072)
  const choose = (scope: "sentence" | "list" | null) => { setLoopScope(scope); onToggleOpen(); };
  return (
    <span className="rate-picker-wrap">
      <button type="button" className="chip loop-btn" data-testid={`${testIdPrefix}-loop-sentence`} aria-label={t(uiLang, "player.loopSentence")} aria-haspopup="menu" aria-expanded={open} aria-pressed={loopCurrent} onClick={onToggleOpen}><Icon name="loop" size={16} /><span>{visible}</span></button>
      {open && (
        <>
          <button type="button" className="rate-picker-backdrop" data-testid={`${testIdPrefix}-repeat-scope-backdrop`} aria-label={t(uiLang, "player.rateClose")} onClick={onToggleOpen} />
          <div className={`rate-picker repeat-scope-picker${testIdPrefix === "mini" ? " mini-repeat-scope-picker" : ""}`} data-testid={`${testIdPrefix}-repeat-scope-picker`} role="menu" aria-label={t(uiLang, "player.repeatScopePick")}>
            <button type="button" className="chip rate-picker-option" data-testid={`${testIdPrefix}-repeat-scope-sentence`} role="menuitemradio" aria-checked={loopScope === "sentence"} aria-pressed={loopScope === "sentence"} onClick={() => choose("sentence")}><Icon name="loop" size={16} /><span>{t(uiLang, "player.repeatSentence")}</span></button>
            <button type="button" className="chip rate-picker-option" data-testid={`${testIdPrefix}-repeat-scope-list`} role="menuitemradio" aria-checked={loopScope === "list"} aria-pressed={loopScope === "list"} onClick={() => choose("list")}><Icon name="library" size={16} /><span>{t(uiLang, isSubset ? "player.repeatWholeSession" : "player.repeatWholeLesson")}</span></button>
            {loopCurrent && <button type="button" className="chip rate-picker-option" data-testid={`${testIdPrefix}-repeat-scope-stop`} role="menuitem" onClick={() => choose(null)}><Icon name="close" size={16} /><span>{t(uiLang, "player.repeatStop")}</span></button>}
          </div>
        </>
      )}
      <span hidden data-last-scope={lastLoopScope} />
    </span>
  );
}

function PlayerStage() {
  const { store, activeId, playing, playPhase, playStepKind, speakWindow, speaking, speakingPrompt, playEnded, playSession, gradeCurrent, stoppedGradeTarget, gradeStoppedCurrent, gradeHeld, gradeFrozen, gradeCycle, gradeWindow, holdGrade, resumeGrade, skipPause, replayCurrent, loopCurrent, setSheetOpen, playLesson, playOne, playReviewItems, stopPlayback, goTo, rate, setRate, practiceOrder, setPracticeOrder, showPromptText, setShowPromptText, promptVisible, promptText, pauseScale, setPauseScale, sleepTimer, setSleepTimer, uiLang, difficultHintPairId, notice } = useLessons();
  const holdTimer = useRef<number | null>(null);
  const [ratePickerOpen, setRatePickerOpen] = useState(false);
  const [sleepPickerOpen, setSleepPickerOpen] = useState(false);
  const [repeatPickerOpen, setRepeatPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement | null>(null);
  const dragStartY = useRef<number | null>(null);
  const closeSettings = () => { setSettingsOpen(false); settingsButtonRef.current?.focus(); };
  // ADR 0074: no existing pointer-type helper in the app; use the real
  // primary pointer via matchMedia("(pointer: fine)") — mouse/trackpad on
  // desktop keeps "chuột" wording, touch devices keep the finger wording.
  const [finePointer, setFinePointer] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(pointer: fine)");
    const sync = () => setFinePointer(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!ratePickerOpen && !sleepPickerOpen && !repeatPickerOpen && !settingsOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setRatePickerOpen(false); setSleepPickerOpen(false); setRepeatPickerOpen(false); if (settingsOpen) closeSettings(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ratePickerOpen, sleepPickerOpen, repeatPickerOpen, settingsOpen]);
  const lesson = store.lessons.find((item) => item.id === activeId);
  const dialogRef = useDialogFocus(Boolean(lesson), () => { stopPlayback(); setSheetOpen(false); });
  if (!lesson) return null;
  const isPlaying = Boolean(playing && playing.lessonId === lesson.id);
  const index = isPlaying && playing ? playing.pairIndex : lesson.currentIndex;
  // ADR 0160: due/difficult sessions progress by session position (X of session total), not lesson pair index.
  const sessionActive = Boolean(playSession && playSession.kind !== "lesson" && playSession.items.length);
  const sessionPos = sessionActive && playing ? playSession!.items.findIndex((ref) => ref.lessonId === playing.lessonId && ref.index === playing.pairIndex) : -1;
  const inSession = sessionActive && (isPlaying || sessionPos >= 0);
  const sRef = inSession && sessionPos >= 0 ? playSession!.items[sessionPos] : undefined;
  const pair = (sRef ? store.lessons.find((i) => i.id === sRef.lessonId)?.pairs.find((pp) => pp.id === sRef.pairId) : undefined) ?? lesson.pairs[index];
  const hasVietnamese = Boolean(pair?.vietnamese.trim());
  const ended = playEnded && playEnded.lessonId === lesson.id && !playing ? playEnded : null;
  const hardLeft = store.lessons.reduce((total, item) => total + item.pairs.filter((itemPair) => itemPair.difficult).length, 0);
  const langPair = lessonLangPair(lesson);
  const seekable = !playing || playing.kind === "lesson" || sessionActive;
  const noSpeechRecognition = typeof window !== "undefined" && !(window as unknown as Record<string, unknown>).SpeechRecognition && !(window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  // Nearest unfinished lesson (newest first) other than this one — the single
  // primary action on the end screen. No streak/XP is shown: no real streak
  // data exists, so nothing is invented (ADR 0049).
  const nextLesson = store.lessons
    .filter((item) => item.id !== lesson.id && !item.completed && !item.sample && item.pairs.length > 0)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const pauseLabels: TKey[] = ["player.pauseShort", "player.pauseMid", "player.pauseLong"];
  const pausePresetIndex = PAUSE_PRESETS.indexOf(pauseScale as (typeof PAUSE_PRESETS)[number]);

  // Media-standard transport (ADR 0050): previous/next sentence flank the play
  // control on the full-screen stage in every state, and the pause-length
  // steppers live here too — the settings sheet keeps the same control, so
  // neither feature is lost. Touch targets come from tokens (icon-btn/chip).
  const pauseStepper = (
    <span className="player-pause-stepper" data-testid="stage-pause-stepper">
      <button type="button" className="chip" data-testid="pause-dec" aria-label={t(uiLang, "player.pauseDec")} disabled={pausePresetIndex <= 0} onClick={() => setPauseScale(neighbourPauseScale(pauseScale, -1))}>−</button>
      <span className="muted" aria-hidden="true">{t(uiLang, "player.pauseLabel")} · {t(uiLang, pauseLabels[Math.max(0, pausePresetIndex)])} · {tx(uiLang, "player.pauseEstimate", { n: Math.round(pauseMsForText(pair?.english ?? "", pauseScale) / 100) / 10 })}</span>
      <button type="button" className="chip" data-testid="pause-inc" aria-label={t(uiLang, "player.pauseInc")} disabled={pausePresetIndex >= PAUSE_PRESETS.length - 1} onClick={() => setPauseScale(neighbourPauseScale(pauseScale, 1))}>+</button>
    </span>
  );
  const navIndex = inSession && sessionPos >= 0 ? sessionPos : index;
  const navTotal = inSession ? playSession!.items.length : lesson.pairs.length;
  const prevButton = (
    <button type="button" className="icon-btn transport-nav-btn" data-testid="stage-prev" aria-label={t(uiLang, "player.prev")} disabled={!seekable || navIndex <= 0} onClick={() => goTo(navIndex - 1)}><Icon name="prev" /><span className="transport-nav-label">{t(uiLang, "player.prevShort")}</span></button>
  );
  const nextButton = (
    <button type="button" className="icon-btn transport-nav-btn" data-testid="stage-next" aria-label={t(uiLang, "player.next")} disabled={!seekable || navIndex >= navTotal - 1} onClick={() => goTo(navIndex + 1)}><Icon name="next" /><span className="transport-nav-label">{t(uiLang, "player.nextShort")}</span></button>
  );
  // ADR 0051: speed chip lives on the stage transport beside play (like the
  // mini's mini-rate), always visible; the settings sheet keeps its copy.
  // ADR 0070: tap only opens the direct picker; no hold gesture (slow hands must not trigger it).
  // ADR 0052: one-touch replay of the CURRENT sentence, always on the stage
  // transport next to play/pause. While playing it re-speaks the current pair
  // at the current rate/mode without moving the index (replayCurrent); stopped
  // it plays just this pair via playOne. No auto-loop toggle/state.
  const replaySentenceButton = (
    <button type="button" className="chip transport-replay-btn" data-testid="stage-replay-sentence" aria-label={t(uiLang, "player.replaySentence")} onClick={() => (playing ? replayCurrent() : playOne(lesson, index))}><Icon name="replay" size={16} /><span>{t(uiLang, "player.replayShort")}</span></button>
  );
  // ADR 0054/0057: auto-loop toggle beside replay, now with a short visible
  // word next to the glyph ("Tự lặp" / "Đang lặp") so it is recognisable at a
  // glance; aria-pressed (and the chip pressed token) keep the on-state.
  // On = this sentence repeats at the current rate/mode after each cycle
  // until toggled off, the sentence changes, or the player closes
  // (providers clears loopRef in goTo/stopPlayback). Mechanism unchanged.
  const loopSentenceButton = (
    <>
      <RepeatScopeButton testIdPrefix="stage" open={repeatPickerOpen} onToggleOpen={() => { setRepeatPickerOpen((v) => !v); setRatePickerOpen(false); setSleepPickerOpen(false); }} />
      {loopCurrent && <p className="hint loop-active-hint" data-testid="loop-active-hint">{t(uiLang, "player.loopActiveHint")}</p>}
    </>
  );
  // ADR 0062: sleep preset on the stage transport beside speed/loop (the mini
  // keeps no sleep control per ADR 0038/0059). One compact chip names the
  // current preset; tapping opens the same preset list as the settings sheet,
  // a choice applies immediately, Esc or an outside tap closes. The mechanism
  // (sentence-boundary stop, ADR 0060) and the settings copy are unchanged.
  const sleepOptions: { value: SleepTimerOption; label: string }[] = [
    { value: "off", label: t(uiLang, "player.sleepOff") },
    { value: "5", label: tx(uiLang, "player.sleepMinutes", { n: 5 }) },
    { value: "10", label: tx(uiLang, "player.sleepMinutes", { n: 10 }) },
    { value: "20", label: tx(uiLang, "player.sleepMinutes", { n: 20 }) },
    { value: "sentence-end", label: t(uiLang, "player.sleepEndSentence") },
  ];
  const sleepButton = (
    <span className="rate-picker-wrap">
      <button type="button" className="chip sleep-chip" data-testid="stage-sleep" aria-haspopup="true" aria-expanded={sleepPickerOpen} aria-label={tx(uiLang, "player.sleepChip", { state: sleepOptions.find((o) => o.value === sleepTimer)?.label ?? "" })} onClick={() => { setSleepPickerOpen((v) => !v); setRatePickerOpen(false); setRepeatPickerOpen(false); }}><Icon name="moon" size={16} /><span>{tx(uiLang, "player.sleepChip", { state: sleepOptions.find((o) => o.value === sleepTimer)?.label ?? "" })}</span></button>
      {sleepPickerOpen && (
        <>
          <button type="button" className="rate-picker-backdrop" data-testid="stage-sleep-backdrop" aria-label={t(uiLang, "player.rateClose")} onClick={() => setSleepPickerOpen(false)} />
          <div className="rate-picker" data-testid="stage-sleep-picker" role="group" aria-label={t(uiLang, "player.sleepPick")}>
            {sleepOptions.map((o) => (
              <button key={o.value} type="button" className="chip rate-picker-option" data-testid={`stage-sleep-option-${o.value}`} aria-pressed={o.value === sleepTimer} onClick={() => { setSleepTimer(o.value); setSleepPickerOpen(false); }}>{o.label}</button>
            ))}
          </div>
        </>
      )}
    </span>
  );
  const rateButton = (
    <span className="rate-picker-wrap">
      <button type="button" className="chip stage-rate" data-testid="stage-rate" aria-haspopup="true" aria-expanded={ratePickerOpen} aria-label={tx(uiLang, "player.rateLabel", { rate })}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => { setRatePickerOpen((v) => !v); setSleepPickerOpen(false); setRepeatPickerOpen(false); }}>{rateLabel(uiLang, rate)}</button>
      {ratePickerOpen && (
        <>
          <button type="button" className="rate-picker-backdrop" data-testid="stage-rate-backdrop" aria-label={t(uiLang, "player.rateClose")} onClick={() => setRatePickerOpen(false)} />
          <div className="rate-picker" data-testid="stage-rate-picker" role="group" aria-label={t(uiLang, "player.ratePick")}>
            {RATES.map((r) => (
              <button key={r} type="button" className="chip rate-picker-option" data-testid={`stage-rate-option-${r}`} aria-pressed={r === rate} onClick={() => { setRate(r); setRatePickerOpen(false); }}>{rateOptionLabel(uiLang, r)}</button>
            ))}
          </div>
        </>
      )}
    </span>
  );

  function exit() {
    stopPlayback();
    setSheetOpen(false);
  }


  function clearHoldTimer() {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }
  function beginHold() {
    clearHoldTimer();
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      holdGrade();
    }, 500);
  }

  let body;
  let revealControls = null;
  if (ended) {
    body = (
      <>
        <h2 className="stage-done">{t(uiLang, "player.doneTitle")}</h2>
        <p className="muted">{tx(uiLang, "player.endedSummary", { ok: ended.ok, no: ended.no })}{(ended.skipped + Math.max(0, ended.total - ended.ok - ended.no - ended.skipped)) > 0 ? tx(uiLang, "player.endedSkipped", { n: ended.skipped + Math.max(0, ended.total - ended.ok - ended.no - ended.skipped) }) : ""}{ended.kind === "difficult" ? tx(uiLang, "player.endedHardLeft", { n: hardLeft }) : ""}</p>
        <SpeakingFeedback lessonId={lesson.id} index={ended.pairIndex} />
      </>
    );
  } else if (!pair) {
    body = <p className="muted">{t(uiLang, "player.emptyLesson")}</p>;
  } else if (isPlaying && playPhase === "listen") {
    body = (
      <>
        <div className="wave" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        {/* ADR 0139: vi-first shows only the Vietnamese prompt while the
            learner guesses/speaks; English appears at the model step (timer
            up) and reveal. en-first keeps the English prompt visible. */}
        {!(practiceOrder === "vi-first" && playStepKind === "prompt") && (!promptVisible || promptText !== pair.english) && <div className="stage-en" data-testid="stage-en-listening"><HighlightedText pair={pair} /></div>}
        {promptVisible && promptText && <p className="stage-prompt" data-testid="prompt-text">{promptText}</p>}
        <p className="stage-status" role="status">{tx(uiLang, "player.playingNow", { n: index + 1, total: lesson.pairs.length })}</p>
        {/* The model sentence playing here is the "hear the result" moment, so the speaking grade belongs on this screen too, as soon as the attempt has been scored. */}
        <SpeakingFeedback lessonId={lesson.id} index={index} />
      </>
    );
  } else if (isPlaying && playPhase === "speak") {
    body = (
      <>
        {!(speaking === "off" && speakingPrompt === "off") && speakWindow && <SpeakCountdown key={`${lesson.id}-${index}`} ringKey={`${lesson.id}-${index}`} startedAt={speakWindow.startedAt} deadlineAt={speakWindow.deadlineAt} uiLang={uiLang} />}
        {practiceOrder !== "vi-first" && (!promptVisible || promptText !== pair.english) && <div className="stage-en" data-testid="stage-en-speaking"><HighlightedText pair={pair} /></div>}
        {promptVisible && promptText && <p className="stage-prompt" data-testid="prompt-text">{promptText}</p>}
        {speaking === "off" && noSpeechRecognition && <p className="muted" data-testid="no-speech-recognition-note">{t(uiLang, "player.noSpeechSelfGrade")}</p>}
        {speaking === "off" && speakingPrompt === "off" ? <p className="muted speak-phase-label" data-testid="listen-only-phase">{t(uiLang, "player.listenOnlySpeaking")} · {t(uiLang, "player.micOffNote")}</p> : <p className="muted speak-phase-label">{speaking !== "off" && <span className="mic-live-dot" data-testid="mic-live-dot" aria-hidden="true" />}{t(uiLang, "player.speakingNow")}</p>}
        <button type="button" className="btn" style={{ width: "auto", padding: "10px 24px" }} onClick={skipPause}>{t(uiLang, "player.done")}</button>
      </>
    );
  } else {
    revealControls = isPlaying && playPhase === "reveal" ? (
      <>
        <div className="player-transport" data-testid="reveal-transport">
          <div className="player-transport-row reveal-transport-row">
            {prevButton}
            {replaySentenceButton}
            {nextButton}
          </div>
          <div className="reveal-pause-row">
            <button type="button" className="btn self-grade-tap" data-testid="grade-pause-toggle" aria-label={gradeHeld ? t(uiLang, "player.gradeResume") : t(uiLang, "player.quickPause")} onClick={gradeHeld ? resumeGrade : holdGrade}>{gradeHeld ? t(uiLang, "player.gradeResume") : t(uiLang, "player.quickPause")}</button>
          </div>
        </div>
        {gradeHeld && gradeFrozen && (
          <div className="grade-countdown grade-countdown-frozen" data-testid="grade-countdown-frozen">
            <div className="grade-countdown-track" aria-hidden="true"><div className="grade-countdown-bar" style={{ transform: `scaleX(${gradeFrozen.fraction})` }} /></div>
            <span className="grade-countdown-seconds" data-testid="grade-seconds-left-frozen" role="status">{tx(uiLang, "player.secondsLeftPaused", { n: gradeFrozen.seconds })}</span>
          </div>
        )}
        {!gradeHeld && gradeWindow && <GradeCountdown key={`${lesson.id}-${index}-${gradeCycle}`} startedAt={gradeWindow.startedAt} deadlineAt={gradeWindow.deadlineAt} uiLang={uiLang} />}
        <div className="card-actions self-grade-row" data-testid="self-grade">
          <button type="button" className="btn" onClick={() => gradeCurrent(false)}>{t(uiLang, "player.notOk")}</button>
          <button type="button" className="btn primary" onClick={() => gradeCurrent(true)}>{t(uiLang, "player.ok")}</button>
        </div>
      </>
    ) : null;
    body = (
      <>
        <div
          className={isPlaying && playPhase === "reveal" && !gradeHeld ? "holdable holdable-reveal" : "holdable"}
          data-testid="hold-to-read"
          onPointerDown={beginHold}
          onPointerUp={clearHoldTimer}
          onPointerLeave={clearHoldTimer}
          onPointerCancel={clearHoldTimer}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="stage-en" data-testid="stage-en"><HighlightedText pair={pair} /></div><SpeakingNotes pair={pair} /><SentenceVisual pair={pair} />
          <div className="stage-vi">{pair.vietnamese.trim() ? pair.vietnamese : <small>{t(uiLang, "library.noTranslation")}</small>}</div>
          {isPlaying && playPhase === "reveal" && !gradeHeld && <span className="hold-chip" data-testid="hold-chip">{t(uiLang, "player.holdChip")}</span>}
        </div>
        {isPlaying && playPhase === "reveal" && <p className="hold-hint" data-testid="hold-hint">{t(uiLang, finePointer ? "player.holdHintMouse" : "player.holdHint")}</p>}
        <SpeakingFeedback lessonId={lesson.id} index={index} />
        {isPlaying && playPhase === "reveal" ? (
          // ADR 0129: ring stays with the text; transport + grade are pinned below.
          <>
            <svg key={`${lesson.id}-${index}-${gradeCycle}`} className="countdown-ring grade-ring" viewBox="0 0 120 120" role="img" aria-label={gradeHeld ? t(uiLang, "player.gradeHeld") : t(uiLang, "player.gradeCounting")}>
              <circle className="trk" cx="60" cy="60" r="52" />
              <circle className="prg" cx="60" cy="60" r="52" style={{ animationDuration: `${GRADE_WINDOW_MS}ms`, animationPlayState: gradeHeld ? "paused" : "running" }} />
            </svg>
            {gradeHeld && <p className="grade-held" data-testid="grade-held">{t(uiLang, "player.gradeHeld")}</p>}
            {!gradeHeld && <button type="button" className="btn mine-done-btn" data-testid="mine-done" onClick={skipPause}>{t(uiLang, "player.mineDone")}</button>}
          </>
        ) : null}
        {!isPlaying && stoppedGradeTarget?.lessonId === lesson.id && stoppedGradeTarget.pairIndex === index && (
          <div className="card-actions self-grade-row" data-testid="self-grade-stopped">
            <button type="button" className="btn" onClick={() => gradeStoppedCurrent(false)}>{t(uiLang, "player.notOk")}</button>
            <button type="button" className="btn primary" onClick={() => gradeStoppedCurrent(true)}>{t(uiLang, "player.ok")}</button>
          </div>
        )}
        {!(isPlaying && playPhase === "reveal") && (
          <div className="player-transport" data-testid="player-transport">
            <div className="player-transport-chips">
              {loopSentenceButton}
              {rateButton}
              {sleepButton}
            </div>
            <div className="player-transport-row">
              {prevButton}
              <button type="button" className="play-fab" aria-label={lesson.completed ? t(uiLang, "card.playAgain") : t(uiLang, "player.play")} onClick={() => playLesson(lesson)}><Icon name="play" /></button>
              {nextButton}
              {replaySentenceButton}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <section ref={dialogRef} className="player-stage" role="dialog" aria-modal="true" aria-label={tx(uiLang, "player.dialogLabel", { title: lesson.title })}>
      <div className="player-head">
        <button type="button" className="icon-btn" aria-label={t(uiLang, "player.exit")} onClick={exit}><Icon name="close" /></button>
        <h2>{ended ? lesson.title : <>{playing?.kind === "difficult" && <span className="source-badge" data-testid="difficult-session-badge">{tx(uiLang, "player.difficultBadge", { n: store.lessons.reduce((s, l) => s + l.pairs.filter((p) => p.difficult).length, 0) })}</span>}{pair?.difficult && <span className="source-badge" data-testid="difficult-pair-badge">{t(uiLang, "library.difficult")}</span>}{tx(uiLang, "player.sentenceOf", { n: inSession && sessionPos >= 0 ? sessionPos + 1 : index + 1, total: inSession ? playSession!.items.length : lesson.pairs.length })}</>}</h2>
        <span style={{ width: 40 }} aria-hidden="true" />
      </div>
      {notice && <div className="toast stage-notice" role="status" data-testid="stage-notice">{notice}</div>}
      <SleepTimerStatus />
      {!ended && (inSession ? playSession!.items.length > 1 : lesson.pairs.length > 1) && (
        <SentenceSeek index={inSession && sessionPos >= 0 ? sessionPos : index} total={inSession ? playSession!.items.length : lesson.pairs.length} disabled={!seekable} onSeek={goTo} testId="stage-seek" />
      )}
      <div className="player-body">{body}</div>
      {revealControls && <div className="reveal-controls">{revealControls}</div>}
      {isPlaying && !ended && pair && playPhase !== "reveal" && (
        <div className="player-transport" data-testid="player-transport">
          <div className="player-transport-chips">
            {loopSentenceButton}
            {rateButton}
            {sleepButton}
          </div>
          <div className="player-transport-row">
            {prevButton}
            <button type="button" className="icon-btn transport-nav-btn" aria-label={t(uiLang, "player.quickPause")} onClick={stopPlayback}><Icon name="pause" /><span className="transport-nav-label">{t(uiLang, "player.pauseBtn")}</span></button>
            {nextButton}
            {replaySentenceButton}
          </div>
        </div>
      )}
      {difficultHintPairId && <p className="hint difficult-hint" role="status" data-testid="difficult-hint">{t(uiLang, "difficult.justAdded")}</p>}
      {ended && ended.kind === "lesson" && lesson.sample ? (
        <>
          <Link className="btn primary" href="/import" onClick={() => setSheetOpen(false)}>{t(uiLang, "player.pasteYours")}</Link>
          <button type="button" className="btn loop-cta" onClick={() => playLesson(lesson, 0)}>{t(uiLang, "player.listenAgainFromStart")}</button>
        </>
      ) : ended && ended.kind === "lesson" ? (
        nextLesson ? (
          <>
            <button type="button" className="btn primary" onClick={() => playLesson(nextLesson)}>{t(uiLang, "player.nextLesson")}</button>
            {ended.no > 0 && ended.notOkRefs.length > 0 && <button type="button" className="btn loop-cta" data-testid="ended-practice-not-ok" onClick={() => playReviewItems(ended.notOkRefs)}>{tx(uiLang, "player.practiceNotOk", { n: ended.notOkRefs.length })}</button>}
            <button type="button" className="btn loop-cta" onClick={() => playLesson(lesson, 0)}>{t(uiLang, "player.listenAgainFromStart")}</button>
          </>
        ) : (
          <>
            <button type="button" className="btn primary" onClick={() => playLesson(lesson, 0)}>{t(uiLang, "player.listenAgainFromStart")}</button>
            {ended.no > 0 && ended.notOkRefs.length > 0 && <button type="button" className="btn loop-cta" data-testid="ended-practice-not-ok" onClick={() => playReviewItems(ended.notOkRefs)}>{tx(uiLang, "player.practiceNotOk", { n: ended.notOkRefs.length })}</button>}
            <button type="button" className="btn loop-cta" onClick={exit}>{t(uiLang, "player.backHome")}</button>
          </>
        )
      ) : ended ? (
        <button type="button" className="btn primary" onClick={exit}>{t(uiLang, "player.backHome")}</button>
      ) : null}
      <PlayerTour uiLang={uiLang} active={!ended && !settingsOpen && !gradeWindow && !gradeHeld} />
      {!ended && !isPlaying && (
        <div className="playback-settings-wrap">
          <button ref={settingsButtonRef} type="button" className="chip playback-settings-toggle" data-testid="stage-settings" aria-expanded={settingsOpen} onClick={() => (settingsOpen ? closeSettings() : setSettingsOpen(true))}>{settingsOpen ? t(uiLang, "player.settingsCollapse") : t(uiLang, "player.settings")}</button>
          {settingsOpen && (
          <>
          <button type="button" className="playback-settings-backdrop" data-testid="stage-settings-backdrop" aria-label={t(uiLang, "player.closeSettings")} onClick={closeSettings} />
          <div className="playback-settings-panel" data-testid="stage-settings-panel" role="group" aria-label={t(uiLang, "player.settings")}>
            <div className="playback-settings-handle" role="button" tabIndex={0} aria-label={t(uiLang, "player.closeSettings")}
              onClick={closeSettings}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); closeSettings(); } }}
              onTouchStart={(e) => { dragStartY.current = e.touches[0].clientY; }}
              onTouchMove={(e) => { const y = e.touches[0].clientY; if (dragStartY.current !== null && y - dragStartY.current > 72) { dragStartY.current = null; closeSettings(); } }}
              onTouchEnd={() => { dragStartY.current = null; }} />
            <div className="playback-settings-head">
              <span className="playback-settings-title">{t(uiLang, "player.settings")}</span>
              <button type="button" className="chip playback-settings-close" data-testid="stage-settings-close" onClick={closeSettings}>{t(uiLang, "player.closeSettings")}</button>
            </div>
            <div className="playback-settings-group">
              <p className="playback-settings-label">{t(uiLang, "player.orderLabel")}</p>
              <SegmentedRadio className="chips playback-settings-chips" label={t(uiLang, "player.orderLabel")} value={hasVietnamese && practiceOrder === "vi-first" ? "vi-first" : "en-first"} onChange={(v) => setPracticeOrder(v)} options={[
                { value: "vi-first", label: tx(uiLang, "player.firstLabel", { lang: langLabel(langPair.meaning, uiLang) }), disabled: !hasVietnamese },
                { value: "en-first", label: tx(uiLang, "player.firstLabel", { lang: langLabel(langPair.practice, uiLang) }) },
              ]} />
            </div>
            <div className="playback-settings-group">
              <p className="playback-settings-label">{t(uiLang, "player.sleepLabel")}</p>
              <SegmentedRadio className="chips playback-settings-chips" label={t(uiLang, "player.sleepLabel")} value={sleepTimer} onChange={setSleepTimer} options={sleepOptions} />
            </div>
            <div className="playback-settings-group">
              <p className="playback-settings-label">{t(uiLang, "player.pauseLabel")}</p>
              <div className="playback-settings-pause">
                {pauseStepper}
                <button type="button" className="chip" aria-pressed={showPromptText} onClick={() => setShowPromptText(!showPromptText)}>{t(uiLang, "player.showText")}</button>
              </div>
            </div>
            <SpeakingSettingsGroup />
            <div className="playback-settings-group">
              <button type="button" className="chip" data-testid="stage-tour-replay" onClick={() => { closeSettings(); requestTourReplay(); }}>{t(uiLang, "player.tourReplay")}</button>
            </div>
          </div>
          </>
          )}
        </div>
      )}
    </section>
  );
}

function MiniPlayer() {
  const { store, activeId, playing, sheetOpen, setSheetOpen, playLesson, playOne, replayCurrent, stopPlayback, closeActiveLesson, goTo, rate, setRate, sleepTimer, setSleepTimer, uiLang } = useLessons();
  // ADR 0070: tap only opens the direct picker on mini too; no hold gesture.
  const [miniRatePickerOpen, setMiniRatePickerOpen] = useState(false);
  // ADR 0065: sleep chip on the mini beside speed/loop — same presets as the
  // stage (ADR 0062); a tap opens the picker, a choice applies immediately,
  // Esc or an outside tap closes. Mechanism (sentence-boundary stop) unchanged.
  const [miniSleepPickerOpen, setMiniSleepPickerOpen] = useState(false);
  const [miniRepeatPickerOpen, setMiniRepeatPickerOpen] = useState(false);
  const miniSleepOptions: { value: SleepTimerOption; label: string }[] = [
    { value: "off", label: t(uiLang, "player.sleepOff") },
    { value: "5", label: tx(uiLang, "player.sleepMinutes", { n: 5 }) },
    { value: "10", label: tx(uiLang, "player.sleepMinutes", { n: 10 }) },
    { value: "20", label: tx(uiLang, "player.sleepMinutes", { n: 20 }) },
    { value: "sentence-end", label: t(uiLang, "player.sleepEndSentence") },
  ];
  // ADR 0064/0070: session-only hint that tapping the speed chip opens the picker;
  // hidden for good once the picker has opened once this session (no storage).
  const [miniRateHintSeen, setMiniRateHintSeen] = useState(false);
  useEffect(() => {
    if (!miniRatePickerOpen && !miniSleepPickerOpen && !miniRepeatPickerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setMiniRatePickerOpen(false); setMiniSleepPickerOpen(false); setMiniRepeatPickerOpen(false); } };
    window.addEventListener("keydown", onKey, true);
    // ADR 0063: the picker opens upward from the mini chip, into the guide
    // FAB's zone — lift the FAB by the picker height while it is open
    // (globals.css `.mini-rate-picker-open .guide-fab`, PR73-style offset).
    // ADR 0065: the sleep picker is taller (5 presets), so it uses its own
    // taller FAB lift and the two pickers never open together.
    if (miniRatePickerOpen || miniRepeatPickerOpen) document.body.classList.add("mini-rate-picker-open");
    if (miniSleepPickerOpen) document.body.classList.add("mini-sleep-picker-open");
    return () => { window.removeEventListener("keydown", onKey, true); document.body.classList.remove("mini-rate-picker-open", "mini-sleep-picker-open"); };
  }, [miniRatePickerOpen, miniSleepPickerOpen, miniRepeatPickerOpen]);
  const lesson = store.lessons.find((item) => item.id === activeId);
  if (!lesson || sheetOpen) return null;
  const isPlaying = playing?.kind === "lesson" && playing.lessonId === lesson.id;
  const index = isPlaying ? playing.pairIndex : lesson.currentIndex;
  const total = lesson.pairs.length;
  return (
    <div className="mini" data-testid="mini-player">
      <button className="mini-open" aria-label={tx(uiLang, "player.openPlayerLabel", { title: lesson.title })} onClick={() => setSheetOpen(true)}>
        <span className="cover">{lesson.title.trim().charAt(0).toUpperCase() || "K"}</span>
        <span className="mini-text"><strong>{lesson.title}</strong><small>{tx(uiLang, "media.detail", { n: index + 1, total })}</small></span>
      </button>
      <SentenceSeek index={index} total={total} onSeek={goTo} testId="mini-seek" />
      <button type="button" className="icon-btn" data-testid="mini-prev" aria-label={t(uiLang, "player.prev")} disabled={index <= 0} onClick={() => goTo(index - 1)}><Icon name="prev" /></button>
      <button type="button" className="icon-btn" data-testid="mini-next" aria-label={t(uiLang, "player.next")} disabled={index >= total - 1} onClick={() => goTo(index + 1)}><Icon name="next" /></button>
      {isPlaying
        ? <button className="icon-btn transport-nav-btn" aria-label={t(uiLang, "player.quickPause")} onClick={stopPlayback}><Icon name="pause" /><span className="transport-nav-label">{t(uiLang, "player.pauseBtn")}</span></button>
        : <button className="icon-btn" aria-label={t(uiLang, "player.quickPlay")} onClick={() => playLesson(lesson)}><Icon name="play" /></button>}
      {/* Media-standard mini (ADR 0050): play/pause + sentence step + speed only.
          Pause-length steppers live on the full stage and in its settings sheet. */}
      <button type="button" className="icon-btn" data-testid="mini-replay-sentence" aria-label={t(uiLang, "player.replaySentence")} onClick={() => (isPlaying ? replayCurrent() : playOne(lesson, index))}><Icon name="replay" /></button>
      {/* ADR 0057: same labelled loop toggle as the stage; the mini wraps, so
          it stays within the 390px width measured in player-mini.spec.
          ADR 0065: sleep chip beside loop/speed (supersedes ADR 0062's mini
          omission); the mini wraps to another row at 390px instead of
          overflowing — measured in player-mini.spec. */}
      <RepeatScopeButton testIdPrefix="mini" open={miniRepeatPickerOpen} onToggleOpen={() => { setMiniRepeatPickerOpen((v) => !v); setMiniRatePickerOpen(false); setMiniSleepPickerOpen(false); }} />
      <span className="rate-picker-wrap mini-sleep-picker-wrap">
        <button type="button" className="chip mini-sleep" data-testid="mini-sleep" aria-haspopup="true" aria-expanded={miniSleepPickerOpen} aria-label={tx(uiLang, "player.sleepChip", { state: miniSleepOptions.find((o) => o.value === sleepTimer)?.label ?? "" })} onClick={() => { setMiniSleepPickerOpen((v) => !v); setMiniRatePickerOpen(false); setMiniRepeatPickerOpen(false); }}><Icon name="moon" size={16} /><span>{tx(uiLang, "player.sleepChip", { state: miniSleepOptions.find((o) => o.value === sleepTimer)?.label ?? "" })}</span></button>
        {miniSleepPickerOpen && (
          <>
            <button type="button" className="rate-picker-backdrop" data-testid="mini-sleep-backdrop" aria-label={t(uiLang, "player.rateClose")} onClick={() => setMiniSleepPickerOpen(false)} />
            <div className="rate-picker mini-sleep-picker" data-testid="mini-sleep-picker" role="group" aria-label={t(uiLang, "player.sleepPick")}>
              {miniSleepOptions.map((o) => (
                <button key={o.value} type="button" className="chip rate-picker-option" data-testid={`mini-sleep-option-${o.value}`} aria-pressed={o.value === sleepTimer} onClick={() => { setSleepTimer(o.value); setMiniSleepPickerOpen(false); }}>{o.label}</button>
              ))}
            </div>
          </>
        )}
      </span>
      {!miniRateHintSeen && <span className="mini-rate-hint" data-testid="mini-rate-hint">{t(uiLang, "player.rateHoldHint")}</span>}
      <span className="rate-picker-wrap mini-rate-picker-wrap">
        <button type="button" className="chip mini-rate" data-testid="mini-rate" aria-haspopup="true" aria-expanded={miniRatePickerOpen} aria-label={tx(uiLang, "player.rateLabel", { rate })} title={tx(uiLang, "player.rateLabel", { rate })}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => { setMiniRateHintSeen(true); setMiniRatePickerOpen((v) => !v); setMiniSleepPickerOpen(false); setMiniRepeatPickerOpen(false); }}>{rateLabel(uiLang, rate)}</button>
        {miniRatePickerOpen && (
          <>
            <button type="button" className="rate-picker-backdrop" data-testid="mini-rate-backdrop" aria-label={t(uiLang, "player.rateClose")} onClick={() => setMiniRatePickerOpen(false)} />
            <div className="rate-picker mini-rate-picker" data-testid="mini-rate-picker" role="group" aria-label={t(uiLang, "player.ratePick")}>
              {RATES.map((r) => (
                <button key={r} type="button" className="chip rate-picker-option" data-testid={`mini-rate-option-${r}`} aria-pressed={r === rate} onClick={() => { setRate(r); setMiniRatePickerOpen(false); }}>{rateOptionLabel(uiLang, r)}</button>
              ))}
            </div>
          </>
        )}
      </span>
      <button type="button" className="icon-btn mini-close" data-testid="mini-close" aria-label={t(uiLang, "player.closeMini")} onClick={closeActiveLesson}><Icon name="close" /></button>
    </div>
  );
}

// The Pages build serves under this basePath (next.config.ts PAGES_BASE_PATH) with
// trailing slashes on. usePathname() already strips the basePath, so stripping it
// again by segment is an idempotent no-op there and stays correct for any pathname
// that still carries the prefix; trailing-slash removal is what the Pages URLs need.
const PAGES_BASE_PATH = "/kwantalk";

function normalizeRoutePath(pathname: string | null): string {
  let path = pathname ?? "/";
  if (path === PAGES_BASE_PATH) path = "/";
  else if (path.startsWith(`${PAGES_BASE_PATH}/`)) path = path.slice(PAGES_BASE_PATH.length);
  path = path.replace(/\/+$/, "");
  return path === "" ? "/" : path;
}

export function AppChrome({ children }: { children: ReactNode }) {
  const pathname = normalizeRoutePath(usePathname());
  const onLibrary = pathname === "/my-lessons";
  const { notice, setNotice, removed, undoRemove, sheetOpen, activeId, store, uiLang, syncStatus, syncNow, syncBackend, syncDirty, eodPending } = useLessons();
  const online = useOnline();

  useEffect(() => {
    if (online) navigator.serviceWorker?.controller?.postMessage("refresh-shell");
  }, [online]);

  // ADR 0054: badge count for the schedule tab — the real due queue length
  // (same number as the schedule hero line, overdue included), refreshed on
  // the minute so sentences becoming due surface without a reload. Shown
  // regardless of the reminders switch (tab is always visible, ADR 0048).
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today is only known on the client
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const scheduleDueCount = nowMs === null ? 0 : dueCount(store, nowMs);

  const tabs = [
    { href: "/", label: t(uiLang, "nav.learn"), icon: <Icon name="home" size={20} /> },
    { href: "/schedule", label: t(uiLang, "nav.schedule"), icon: <Icon name="clock" size={20} /> },
    { href: "/my-lessons", label: t(uiLang, "library.title"), icon: <Icon name="library" size={20} /> },
    { href: "/settings", label: t(uiLang, "settings.title"), icon: <Icon name="settings" size={20} /> },
  ];

  const driveCloudState = syncStatus.state === "syncing" ? "syncing" : !online ? "offline" : syncStatus.state === "error" ? "error" : eodPending ? "pending" : syncDirty ? "dirty" : "clean";
  const driveCloudLabel = driveCloudState === "syncing" ? t(uiLang, "sync.cloudSyncing") : driveCloudState === "offline" ? t(uiLang, "sync.cloudOffline") : driveCloudState === "error" ? t(uiLang, "sync.cloudError") : driveCloudState === "pending" ? t(uiLang, "sync.eodPending") : driveCloudState === "dirty" ? t(uiLang, "sync.cloudDirty") : t(uiLang, "sync.cloudClean");
  const driveCloudShort = driveCloudState === "syncing" ? t(uiLang, "sync.cloudShortSyncing") : driveCloudState === "offline" ? t(uiLang, "sync.cloudShortOffline") : driveCloudState === "error" ? t(uiLang, "sync.cloudShortError") : driveCloudState === "pending" || driveCloudState === "dirty" ? t(uiLang, "sync.cloudShortPending") : t(uiLang, "sync.cloudShortClean");
  // Persistent sync status for every active backend (folder is the Cloudflare
  // Pages path where Drive OAuth is unavailable); 'off' shows nothing.
  const syncBackendLabel = syncBackend === "local-folder" ? t(uiLang, "sync.backendFolder") : syncBackend === "cloudflare" ? t(uiLang, "sync.backendCloud") : null;
  const syncAriaLabel = syncBackend === "local-folder"
    ? driveCloudState === "syncing" ? t(uiLang, "sync.folderSyncing") : driveCloudState === "offline" ? t(uiLang, "sync.folderOffline") : driveCloudState === "error" ? t(uiLang, "sync.folderError") : driveCloudState === "clean" ? t(uiLang, "sync.folderClean") : t(uiLang, "sync.folderDirty")
    : syncBackend === "cloudflare"
      ? driveCloudState === "syncing" ? t(uiLang, "sync.cfSyncing") : driveCloudState === "offline" ? t(uiLang, "sync.cfOffline") : driveCloudState === "error" ? t(uiLang, "sync.cfError") : driveCloudState === "clean" ? t(uiLang, "sync.cfClean") : t(uiLang, "sync.cfDirty")
      : driveCloudLabel;
  const syncVisibleLabel = syncBackendLabel ? `${syncBackendLabel} · ${driveCloudShort}` : driveCloudShort;
  const syncIcon = (
    <span className="sync-cloud-icon" aria-hidden="true">
      <Icon name="cloud" size={20} />
      {driveCloudState === "error" && <span className="sync-error-badge" data-testid="sync-error-badge">✕</span>}
    </span>
  );
  // Same mini-open condition the guide FAB lifts on; toasts lift with it too.
  const miniOpen = Boolean(activeId && !sheetOpen && store.lessons.some((lesson) => lesson.id === activeId));

  return (
    <PomodoroHost>
      {!online && <div className="offline-bar" role="status">{t(uiLang, "player.offline")}</div>}
      <main className={onLibrary ? "shell shell-library" : "shell"}>
        <div className="topbar">
          {pathname !== "/import" && <Link className="btn" href="/import">{t(uiLang, "nav.addLesson")}</Link>}
          {syncBackend !== "off" && (driveCloudState === "error" && syncBackend === "local-folder"
            ? <button type="button" className="sync-cloud sync-cloud-error" aria-label={syncAriaLabel} data-testid="drive-cloud" data-backend={syncBackend} onClick={() => void syncNow("grant")}>{syncIcon}<span className="sync-dot sync-dot-error" aria-hidden="true" /><span className="sync-cloud-label">{syncVisibleLabel}</span></button>
            : driveCloudState === "error"
            ? <Link className="sync-cloud sync-cloud-error" href="/settings" aria-label={syncAriaLabel} data-testid="drive-cloud" data-backend={syncBackend}>{syncIcon}<span className={`sync-dot sync-dot-${driveCloudState}`} aria-hidden="true" /><span className="sync-cloud-label">{syncVisibleLabel}</span></Link>
            : <button type="button" className={`sync-cloud${driveCloudState === "dirty" || driveCloudState === "pending" ? " sync-cloud-dirty" : ""}`} data-testid="drive-cloud" data-backend={syncBackend} aria-label={syncAriaLabel} aria-busy={driveCloudState === "syncing"} disabled={driveCloudState === "syncing" || driveCloudState === "offline"} onClick={() => void syncNow("manual")}>{syncIcon}<span className={`sync-dot sync-dot-${driveCloudState}`} aria-hidden="true" /><span className="sync-cloud-label">{syncVisibleLabel}</span></button>)}
        </div>
        {children}
      </main>
      <MiniPlayer />
      <div hidden={sheetOpen} className={miniOpen ? "guide-above-mini" : undefined}>
        <GuideChat />
      </div>
      <nav className="tabbar" data-testid="main-nav" aria-label={t(uiLang, "nav.mainLabel")}>
        {/* ADR 0113: desktop-only brand wordmark (display:none below 1024px);
            a span, not a 5th link, so the tab count/aria stays exactly 4. */}
        <span className="tabbar-brand" data-testid="tabbar-brand">{BRAND_NAME}</span>
        {tabs.map((tab) => {
          const isSchedule = tab.href === "/schedule";
          const badgeCount = isSchedule ? scheduleDueCount : 0;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className="tab"
              aria-current={pathname === tab.href ? "page" : undefined}
              aria-label={badgeCount > 0 ? `${tab.label}. ${tx(uiLang, "nav.scheduleBadge", { count: badgeCount })}` : undefined}
            >
              <span className="tab-icon" aria-hidden="true">
                {tab.icon}
                {badgeCount > 0 && (
                  <span className="tab-badge" data-testid="schedule-tab-badge" aria-hidden="true">{badgeCount > 99 ? "99+" : badgeCount} {t(uiLang, "nav.scheduleBadgeUnit")}</span>
                )}
              </span>
              <span className="tab-label">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
      {sheetOpen && activeId && <PlayerStage />}
      {removed && <div className={`toast second${miniOpen ? " above-mini" : ""}`} role="status">{t(uiLang, "toast.pairRemoved")} <button className="toast-undo" onClick={undoRemove}>{t(uiLang, "toast.undo")}</button></div>}
      {notice && !sheetOpen && <div className={`toast${miniOpen ? " above-mini" : ""}`} aria-live="polite" data-testid="app-toast"><span className="toast-text">{notice}</span><button type="button" className="toast-close" aria-label={t(uiLang, "settings.closeModal")} onClick={() => setNotice("")}>×</button></div>}
    </PomodoroHost>
  );
}

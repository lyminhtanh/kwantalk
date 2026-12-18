"use client";

import { Icon } from "./icon-set";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { lessonLangPair, SentencePair, ttsLang, withAttempt, withGrade } from "@/lib/lessons";
import { createAttemptEngine } from "@/lib/attempt-engine";
import { listen, Listening } from "@/lib/listen";
import { reviewQueue, SESSION_SIZES, type SessionSize } from "@/lib/review";
import { readPracticePrefs, writePracticePrefs } from "@/lib/practice-prefs";
import { SegmentedRadio } from "./segmented-radio";
import { HighlightedText, PairNote, SpeakingNotes, SentenceVisual, TokenNotes } from "./sentence-rich";
import { Attempt, scoreAttempt } from "@/lib/score";
import { ENGINES } from "@/lib/speech";
import { t, tx, type TKey } from "@/lib/i18n";
import { hasSourceAudio, playClipAwaitable, stopSourceAudio } from "@/lib/source-audio";
import { useLessons } from "./providers";
import { useKeepAwake } from "./use-keep-awake";
import { useDialogFocus } from "./use-dialog-focus";

const MAX_TRIES = 3;
const LISTEN_MS = 6000;
const LEVEL_LABEL: Record<string, TKey> = { correct: "level.correct", close: "level.close", wrong: "level.wrong", silent: "level.silent" };

type Item = { lessonId: string; pairId: string };
type Phase = "prompt" | "ready" | "listening" | "heard" | "answer" | "done";

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
/** Check microphone permission. Returns true if granted, false otherwise. */
async function checkMicPermission(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({ name: "microphone" } as PermissionDescriptor).catch(() => null);
    if (status && status.state === "granted") return true;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return true;
  } catch {
    return false;
  }
}
const cancelSpeech = () => ENGINES.forEach((engine) => engine.cancel());

/** A practice session: answer each sentence before hearing the model (ADR 0011). */
export function PracticeSession({ onClose }: { onClose: () => void }) {
  const { store, patchLesson, speakText, speaking, setNotice, uiLang, difficultHintPairId, showDifficultHint, originalFirst, rate } = useLessons();
  const router = useRouter();
  const [sessionSize, setSessionSize] = useState<SessionSize>(() => readPracticePrefs().sessionSize);
  const [items, setItems] = useState<Item[]>(() => reviewQueue(store.lessons, Date.now()).slice(0, readPracticePrefs().sessionSize).map((item) => ({ lessonId: item.lessonId, pairId: item.pair.id })));
  const [position, setPosition] = useState(0);
  const [phase, setPhase] = useState<Phase>("prompt");
  const [tries, setTries] = useState(0);
  const [last, setLast] = useState<Attempt | null>(null);
  const [tally, setTally] = useState({ correct: 0, total: 0 });
  const [selfGrade, setSelfGrade] = useState(speaking === "off");
  const [micAllowed, setMicAllowed] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(LISTEN_MS / 1000));
  useKeepAwake(true);
  const run = useRef(0);
  const ear = useRef<Listening | null>(null);
  const readyResolve = useRef<(() => void) | null>(null);
  const releaseReady = () => { const resolve = readyResolve.current; readyResolve.current = null; resolve?.(); };
  const storeRef = useRef(store);

  useEffect(() => {
    storeRef.current = store;
  });

  // Mic permission check (ADR 0143): ask only when the speaking step starts,
  // never before first play. Already-granted permissions are left alone; a
  // denial falls through to the existing mic-failure flow in the speak step.
  useEffect(() => {
    let alive = true;
    checkMicPermission().then(allowed => { if (alive) setMicAllowed(allowed); });
    return () => { alive = false; };
  }, []);

  // Remaining speaking seconds (ADR 0057): tick on the same 200ms cadence as
  // the player's SpeakCountdown, from the moment this attempt's listening starts.
  useEffect(() => {
    if (phase !== "listening") return;
    const startedAt = Date.now();
    const tick = () => {
      const next = Math.max(0, Math.ceil((LISTEN_MS - (Date.now() - startedAt)) / 1000));
      // ADR 0141: bail out when the whole second is unchanged — the 200ms tick
      // otherwise re-renders the whole practice session 5×/second for nothing.
      setSecondsLeft((prev) => (prev === next ? prev : next));
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [phase, tries]);

  const lookup = (lessons: typeof store.lessons, item: Item | undefined) => {
    const lesson = item && lessons.find((value) => value.id === item.lessonId);
    const pair = lesson?.pairs.find((value) => value.id === item?.pairId);
    return lesson && pair ? { lesson, pair } : null;
  };
  // Effects read the latest store through the ref; rendering reads it directly.
  const find = (item: Item | undefined) => lookup(storeRef.current.lessons, item);
  const current = lookup(store.lessons, items[position]);

  // ADR 0135: the model answer tries the recorded clip first (same rule as the
  // lesson player, ADR 0074); TTS is only the per-sentence fallback.
  async function speakModel(lessonId: string, pair: SentencePair, lang: string) {
    if (originalFirst && pair.clip && (await hasSourceAudio(lessonId))) {
      try {
        if (await playClipAwaitable(lessonId, pair.clip, rate)) return;
      } catch (error) {
        console.error("Could not play the recorded clip", error);
      }
    }
    const srcLesson = storeRef.current.lessons.find((entry) => entry.id === lessonId);
    await speakText(pair.english, lang, pair.enAudioKey ? { audioKey: pair.enAudioKey, feedId: srcLesson?.source?.feed } : undefined);
  }

  function record(item: Item, change: (pair: SentencePair) => SentencePair) {
    patchLesson(item.lessonId, (lesson) => ({ ...lesson, pairs: lesson.pairs.map((pair) => (pair.id === item.pairId ? change(pair) : pair)) }));
  }

  function finishItem(item: Item, correct: boolean) {
    const now = Date.now();
    record(item, (pair) => withGrade(pair, correct, now));
    if (!correct) showDifficultHint(item.pairId);
    setTally((value) => ({ correct: value.correct + (correct ? 1 : 0), total: value.total + 1 }));
  }

  function advance() {
    setLast(null);
    setTries(0);
    setPhase("prompt");
    setPosition((value) => value + 1);
  }

  // Each sentence: say the meaning-language prompt, then either listen (speaking mode, English pairs only) or wait for "Xem đáp án".
  useEffect(() => {
    const item = items[position];
    if (!item) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the session ends when the list runs out
      setPhase("done");
      return;
    }
    const found = find(item);
    if (!found) {
      advance();
      return;
    }
    run.current += 1;
    const mine = run.current;
    const alive = () => run.current === mine;
    const langPair = lessonLangPair(found.lesson);
    const listenMode = !selfGrade && langPair.practice === "en";

    void (async () => {
      try {
        await speakText(found.pair.vietnamese, ttsLang(langPair.meaning), found.pair.viAudioKey ? { audioKey: found.pair.viAudioKey, feedId: found.lesson.source?.feed } : undefined);
      } catch (error) {
        console.error("Could not speak the prompt", error);
      }
      if (!alive() || !listenMode) return;
      let correct = false;
      for (let attempt = 1; attempt <= MAX_TRIES && alive(); attempt += 1) {
        // ADR 0095: never open the mic/count down until the learner taps ready
        // (first try and every retry alike, so a retry pause is user-paced).
        setTries(attempt - 1);
        if (!micAllowed) {
          // Mic permission denied: keep audio, drop spoken part — self-grade.
          const engine = createAttemptEngine(found.pair.english);
          engine.ingest({ kind: "error" });
          if (engine.micError().notice === "mic-fallback") {
            setNotice(t(uiLang, "practice.micFailSwitch"));
            setSelfGrade(true);
            setPhase("prompt");
          }
          return;
        }
        setPhase("ready");
        await new Promise<void>((resolve) => { readyResolve.current = resolve; });
        readyResolve.current = null;
        if (!alive()) return;
        setTries(attempt);
        setPhase("listening");
        const listening = listen({ lang: "en-US", allowNetwork: speaking === "network", windowMs: LISTEN_MS, settleEnds: true });
        ear.current = listening;
        const outcome = await listening.done;
        ear.current = null;
        if (!alive() || outcome.cancelled) return;
        if (outcome.error) {
          // ADR 0048 via the attempt engine: a failed listen falls back to
          // self-grading for this Câu and fabricates no machine verdict.
          const engine = createAttemptEngine(found.pair.english);
          engine.ingest({ kind: "error" });
          if (engine.micError().notice === "mic-fallback") {
            setNotice(t(uiLang, "practice.micFailSwitch"));
            setSelfGrade(true);
            setPhase("prompt");
          }
          return;
        }
        const result = scoreAttempt(found.pair.english, outcome.heard);
        setLast(result);
        setPhase("heard");
        if (result.level !== "silent") record(item, (pair) => withAttempt(pair, result.score));
        if (result.level === "correct") {
          correct = true;
          break;
        }
        // No auto-retry: the next loop iteration parks on the ready button.
      }
      if (!alive()) return;
      if (!correct) {
        // ADR 0097: tries exhausted in mic mode — park on the answer phase so
        // the learner can self-grade over the machine verdict (or skip) instead
        // of finishItem auto-scheduling from the machine's score.
        setPhase("answer");
        try {
          await speakModel(found.lesson.id, found.pair, ttsLang(langPair.practice));
        } catch (error) {
          console.error("Could not speak the model answer", error);
        }
        return;
      }
      finishItem(item, correct);
      try {
        await speakModel(found.lesson.id, found.pair, ttsLang(langPair.practice));
      } catch (error) {
        console.error("Could not speak the model answer", error);
      }
      if (!alive()) return;
      await wait(600);
      if (alive()) advance();
    })();

    return () => {
      run.current += 1;
      releaseReady();
      ear.current?.cancel();
      cancelSpeech();
      stopSourceAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per sentence, and when self-grading turns on
  }, [position, selfGrade]);

  async function reveal() {
    if (!current) return;
    setPhase("answer");
    try {
      await speakModel(current.lesson.id, current.pair, ttsLang(lessonLangPair(current.lesson).practice));
    } catch (error) {
      console.error("Could not speak the model answer", error);
    }
  }

  // Skip moves on without grading: no withGrade, no tally, no new attempt.
  // Any in-flight listening/speech run is cancelled first so it cannot
  // record a late attempt or grade the skipped sentence.
  function skip() {
    run.current += 1;
    releaseReady();
    ear.current?.cancel();
    ear.current = null;
    cancelSpeech();
    stopSourceAudio();
    advance();
  }

  function grade(remembered: boolean) {
    const item = items[position];
    if (!item) return;
    cancelSpeech();
    stopSourceAudio();
    finishItem(item, remembered);
    advance();
  }

  function close() {
    run.current += 1;
    releaseReady();
    ear.current?.cancel();
    cancelSpeech();
    stopSourceAudio();
    onClose();
  }

  // Start a fresh session from whatever is really still due (ADR 0056):
  // graded sentences now carry a future due date, skipped/overflow ones remain.
  function restart() {
    run.current += 1;
    releaseReady();
    ear.current?.cancel();
    ear.current = null;
    cancelSpeech();
    stopSourceAudio();
    setItems(reviewQueue(storeRef.current.lessons, Date.now()).slice(0, sessionSize).map((item) => ({ lessonId: item.lessonId, pairId: item.pair.id })));
    setPosition(0);
    setTries(0);
    setLast(null);
    setTally({ correct: 0, total: 0 });
    setPhase("prompt");
  }

  function goHome() {
    close();
    router.push("/");
  }

  const dialogRef = useDialogFocus(true, close);

  const effectiveSelfGrade = selfGrade || (current ? lessonLangPair(current.lesson).practice !== "en" : false);
  const [remainingDue, setRemainingDue] = useState(0);
  useEffect(() => {
    if (phase !== "done") return;
    setRemainingDue(reviewQueue(storeRef.current.lessons, Date.now()).length);
  }, [phase, store]);
  const completed = phase === "done" ? items.length : Math.min(position + 1, items.length);
  const progressPct = items.length ? Math.round((completed / items.length) * 100) : 0;

  return (
    <section ref={dialogRef} className="sheet" role="dialog" aria-modal="true" aria-label={t(uiLang, "practice.dialogLabel")}>
      <div className="sheet-inner">
        <div className="practice-progress-bar" role="progressbar" aria-label={t(uiLang, "practice.progressLabel")} aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={completed} aria-valuetext={phase === "done" ? t(uiLang, "practice.doneShort") : tx(uiLang, "media.detail", { n: completed, total: items.length })} data-testid="practice-progress-bar">
          <span style={{ width: `${progressPct}%` }} />
        </div>
        <div className="sheet-top">
          <button type="button" className="icon-btn practice-close" aria-label={t(uiLang, "practice.close")} onClick={close}><Icon name="close" /><span className="icon-btn-label">{t(uiLang, "practice.closeLabel")}</span></button>
          <span className="muted" data-testid="practice-progress">{phase === "done" ? t(uiLang, "practice.doneShort") : tx(uiLang, "media.detail", { n: Math.min(position + 1, items.length), total: items.length })}</span>
        </div>

        {phase === "done" || !current ? (
          <div className="practice-done">
            <h2>{t(uiLang, "practice.doneTitle")}</h2>
            <p data-testid="practice-summary">{tx(uiLang, "practice.summary", { total: tally.total, correct: tally.correct })}</p>
            <p className="hint">{t(uiLang, "practice.scheduleHint")}</p>
            {remainingDue > 0 && <p className="hint" data-testid="practice-remaining-due">{tx(uiLang, "practice.remainingDue", { n: remainingDue })}</p>}
            <p className="hint" data-testid="practice-session-size-label">{t(uiLang, "practice.sessionSizeLabel")}</p>
            <SegmentedRadio className="chips segmented" label={t(uiLang, "practice.sessionSizeLabel")} value={String(sessionSize)} onChange={(value) => { const next = SESSION_SIZES.find((size) => String(size) === value) ?? sessionSize; setSessionSize(next); try { writePracticePrefs({ sessionSize: next }); } catch { /* keep in-memory choice for this mount */ } }} options={SESSION_SIZES.map((size) => ({ value: String(size), label: tx(uiLang, "practice.sessionSizeOption", { n: size }) }))} />
            <p className="hint">{t(uiLang, "practice.sessionSizeHint")}</p>
            {remainingDue > 0 ? (
              <button type="button" className="btn primary" data-testid="practice-continue-cta" onClick={restart}>{t(uiLang, "practice.moreDue")}</button>
            ) : (
              <button type="button" className="btn primary" data-testid="practice-continue-cta" onClick={goHome}>{t(uiLang, "player.backHome")}</button>
            )}
            {remainingDue > 0 ? (
              <button type="button" className="btn" data-testid="practice-secondary-cta" onClick={goHome}>{t(uiLang, "player.backHome")}</button>
            ) : (
              <button type="button" className="btn" data-testid="practice-secondary-cta" onClick={close}>{t(uiLang, "practice.backToSettings")}</button>
            )}
          </div>
        ) : (
          <div className="practice-body">
            <p className="hint">{current.lesson.title}</p>
            {difficultHintPairId && <p className="hint difficult-hint" role="status" data-testid="difficult-hint">{t(uiLang, "difficult.justAdded")}</p>}
            <h2 className="practice-prompt"><HighlightedText pair={current.pair} target /></h2>

            {!effectiveSelfGrade && (
              <div className="speaking" data-testid="practice-feedback">
                {phase === "listening" && <p>{tx(uiLang, "practice.listeningTry", { tries, max: MAX_TRIES })}</p>}
                {phase === "listening" && <p className="practice-countdown-seconds" data-testid="practice-seconds-left" role="status">{tx(uiLang, "player.secondsLeft", { n: secondsLeft })}</p>}
                {last && phase !== "listening" && (
                  <>
                    <p className={`speaking-level ${last.level}`}>{t(uiLang, LEVEL_LABEL[last.level])}</p>
                    {last.level !== "silent" && <p>{tx(uiLang, "player.machineHeard", { heard: last.heard })}</p>}
                    {last.level !== "correct" && tries < MAX_TRIES && <p className="hint">{t(uiLang, "practice.tryAgain")}</p>}
                  </>
                )}
                {last && phase !== "answer" && (last.level === "correct" || tries >= MAX_TRIES) && (<><p className="practice-answer"><HighlightedText pair={current.pair} /></p><SpeakingNotes pair={current.pair} /><PairNote pair={current.pair} /><TokenNotes pair={current.pair} /><SentenceVisual pair={current.pair} /></>)}
              </div>
            )}

            {effectiveSelfGrade && phase === "prompt" && (
              <button className="btn primary" onClick={() => void reveal()}>{t(uiLang, "practice.showAnswer")}</button>
            )}
            {phase === "answer" && (
              <>
                {!effectiveSelfGrade && <p className="hint" data-testid="practice-mic-override-hint">{t(uiLang, "practice.micOverrideHint")}</p>}
                <p className="practice-answer"><HighlightedText pair={current.pair} /></p><SpeakingNotes pair={current.pair} /><PairNote pair={current.pair} /><TokenNotes pair={current.pair} /><SentenceVisual pair={current.pair} />
                <div className="card-actions">
                  <button className="btn primary" data-testid="practice-mic-override-ok" onClick={() => grade(true)}>{t(uiLang, "player.ok")}</button>
                  <button className="btn" data-testid="practice-mic-override-not-ok" onClick={() => grade(false)}>{t(uiLang, "player.notOk")}</button>
                </div>
                <p className="hint" data-testid="practice-grade-hint">{t(uiLang, "practice.gradeHint")}</p>
              </>
            )}
            {!effectiveSelfGrade && phase === "listening" && secondsLeft <= 2 && <p className="hint" role="status">{t(uiLang, "practice.almostOutOfTime")}</p>}
            {!effectiveSelfGrade && phase === "ready" && micAllowed && (
              <button type="button" className="btn primary practice-ready" data-testid="practice-ready" onClick={releaseReady}>{t(uiLang, tries > 0 ? "practice.readyAgain" : "practice.ready")}</button>
            )}
            {!effectiveSelfGrade && phase === "ready" && !micAllowed && (
              <div className="mic-gate-banner" data-testid="practice-mic-gate">
                <p>{t(uiLang, "practice.micGateTitle")}</p>
                <p>{t(uiLang, "practice.micGateDesc")}</p>
                <button type="button" className="btn" data-testid="practice-mic-gate-open" onClick={() => router.push("/settings")}>{t(uiLang, "practice.micGateOpen")}</button>
              </div>
            )}
            {!effectiveSelfGrade && <p className="hint">{t(uiLang, "practice.sayHint")}</p>}
            <button className="btn practice-skip" data-testid="practice-skip" onClick={skip}>{t(uiLang, "practice.skip")}</button>
          </div>
        )}
      </div>
    </section>
  );
}

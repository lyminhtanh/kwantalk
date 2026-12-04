"use client";

import { useEffect, useRef, useState } from "react";
import { SentencePair, withAttempt, withReviewResult } from "@/lib/lessons";
import { listen, Listening } from "@/lib/listen";
import { reviewQueue, SESSION_SIZE } from "@/lib/review";
import { Attempt, scoreAttempt } from "@/lib/score";
import { ENGINES } from "@/lib/speech";
import { useLessons } from "./providers";
import { useKeepAwake } from "./use-keep-awake";

const MAX_TRIES = 3;
const LISTEN_MS = 6000;
const LEVEL_LABEL = { correct: "✓ Máy nghe đúng", close: "≈ Gần đúng", wrong: "✗ Chưa đúng", silent: "Không nghe thấy gì" } as const;

type Item = { lessonId: string; pairId: string };
type Phase = "prompt" | "listening" | "heard" | "answer" | "done";

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const cancelSpeech = () => ENGINES.forEach((engine) => engine.cancel());

/** Today's review card on the Học tab. */
export function PracticeCard() {
  const { store, hydrated, stopPlayback } = useLessons();
  const [now, setNow] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is only read on the client
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [store.lessons]);

  if (!hydrated || !now) return null;
  const count = reviewQueue(store.lessons, now).length;
  return (
    <>
      <article className="card practice-card" aria-label="Ôn tập hôm nay">
        <div className="card-row">
          <span className="cover big" aria-hidden="true">↻</span>
          <div className="card-main">
            <h3 data-testid="review-count">{count ? `Hôm nay ôn ${count} câu` : "Không có câu nào cần ôn hôm nay"}</h3>
            <p>{count ? `Mỗi lượt tối đa ${SESSION_SIZE} câu. Câu khó, câu nói chưa đúng và câu đến hạn.` : "Câu khó, câu nói chưa đúng và câu đến hạn sẽ hiện ở đây."}</p>
          </div>
        </div>
        <div className="card-actions">
          <button className="btn primary" disabled={!count} onClick={() => {
            // Stop a playing lesson first: doing it once the session runs would cut off its first prompt.
            stopPlayback();
            setOpen(true);
          }}>Bắt đầu ôn</button>
        </div>
      </article>
      {open && <PracticeSession onClose={() => setOpen(false)} />}
    </>
  );
}

/** A practice session: answer each sentence before hearing the model (ADR 0011). */
function PracticeSession({ onClose }: { onClose: () => void }) {
  const { store, patchLesson, speakText, speaking, setNotice } = useLessons();
  const [items] = useState<Item[]>(() => reviewQueue(store.lessons, Date.now()).slice(0, SESSION_SIZE).map((item) => ({ lessonId: item.lessonId, pairId: item.pair.id })));
  const [position, setPosition] = useState(0);
  const [phase, setPhase] = useState<Phase>("prompt");
  const [tries, setTries] = useState(0);
  const [last, setLast] = useState<Attempt | null>(null);
  const [tally, setTally] = useState({ correct: 0, total: 0 });
  const [selfGrade, setSelfGrade] = useState(speaking === "off");
  useKeepAwake(true);
  const run = useRef(0);
  const ear = useRef<Listening | null>(null);
  const storeRef = useRef(store);

  useEffect(() => {
    storeRef.current = store;
  });

  const lookup = (lessons: typeof store.lessons, item: Item | undefined) => {
    const lesson = item && lessons.find((value) => value.id === item.lessonId);
    const pair = lesson?.pairs.find((value) => value.id === item?.pairId);
    return lesson && pair ? { lesson, pair } : null;
  };
  // Effects read the latest store through the ref; rendering reads it directly.
  const find = (item: Item | undefined) => lookup(storeRef.current.lessons, item);
  const current = lookup(store.lessons, items[position]);

  function record(item: Item, change: (pair: SentencePair) => SentencePair) {
    patchLesson(item.lessonId, (lesson) => ({ ...lesson, pairs: lesson.pairs.map((pair) => (pair.id === item.pairId ? change(pair) : pair)) }));
  }

  function finishItem(item: Item, correct: boolean) {
    const now = Date.now();
    record(item, (pair) => withReviewResult(pair, correct, now));
    setTally((value) => ({ correct: value.correct + (correct ? 1 : 0), total: value.total + 1 }));
  }

  function advance() {
    setLast(null);
    setTries(0);
    setPhase("prompt");
    setPosition((value) => value + 1);
  }

  // Each sentence: say the Vietnamese prompt, then either listen (speaking mode) or wait for "Xem đáp án".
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

    void (async () => {
      try {
        await speakText(found.pair.vietnamese, "vi-VN");
      } catch (error) {
        console.error("Could not speak the prompt", error);
      }
      if (!alive() || selfGrade) return;
      let correct = false;
      for (let attempt = 1; attempt <= MAX_TRIES && alive(); attempt += 1) {
        setTries(attempt);
        setPhase("listening");
        const listening = listen({ lang: "en-US", allowNetwork: speaking === "network", windowMs: LISTEN_MS });
        ear.current = listening;
        const outcome = await listening.done;
        ear.current = null;
        if (!alive() || outcome.cancelled) return;
        if (outcome.error) {
          setNotice("Không nghe được qua micro. Lượt này chuyển sang tự chấm.");
          setSelfGrade(true);
          setPhase("prompt");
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
        if (attempt < MAX_TRIES) await wait(1200);
      }
      if (!alive()) return;
      finishItem(item, correct);
      try {
        await speakText(found.pair.english, "en-US");
      } catch (error) {
        console.error("Could not speak the model answer", error);
      }
      if (!alive()) return;
      await wait(600);
      if (alive()) advance();
    })();

    return () => {
      run.current += 1;
      ear.current?.cancel();
      cancelSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per sentence, and when self-grading turns on
  }, [position, selfGrade]);

  async function reveal() {
    if (!current) return;
    setPhase("answer");
    try {
      await speakText(current.pair.english, "en-US");
    } catch (error) {
      console.error("Could not speak the model answer", error);
    }
  }

  function grade(remembered: boolean) {
    const item = items[position];
    if (!item) return;
    finishItem(item, remembered);
    advance();
  }

  function close() {
    run.current += 1;
    ear.current?.cancel();
    cancelSpeech();
    onClose();
  }

  return (
    <section className="sheet" role="dialog" aria-label="Ôn tập">
      <div className="sheet-inner">
        <div className="sheet-top">
          <button className="icon-btn" aria-label="Đóng ôn tập" onClick={close}>⌄</button>
          <span className="muted" data-testid="practice-progress">{phase === "done" ? "Xong" : `Câu ${Math.min(position + 1, items.length)}/${items.length}`}</span>
        </div>

        {phase === "done" || !current ? (
          <div className="practice-done">
            <h2>Đã ôn xong</h2>
            <p data-testid="practice-summary">Đã ôn {tally.total} câu · đúng {tally.correct}</p>
            <p className="hint">Câu đúng sẽ quay lại sau 1, 3, 7 rồi 14 ngày. Câu sai quay lại sau 1 ngày.</p>
            <button className="btn primary" onClick={close}>Xong</button>
          </div>
        ) : (
          <div className="practice-body">
            <p className="hint">{current.lesson.title}</p>
            <h2 className="practice-prompt">{current.pair.vietnamese}</h2>

            {!selfGrade && (
              <div className="speaking" data-testid="practice-feedback">
                {phase === "listening" && <p>🎙 Đang nghe… (lần {tries}/{MAX_TRIES})</p>}
                {last && phase !== "listening" && (
                  <>
                    <p className={`speaking-level ${last.level}`}>{LEVEL_LABEL[last.level]}</p>
                    {last.level !== "silent" && <p>Máy nghe: “{last.heard}”</p>}
                    {last.level !== "correct" && tries < MAX_TRIES && <p className="hint">Thử lại…</p>}
                  </>
                )}
                {last && (last.level === "correct" || tries >= MAX_TRIES) && <p className="practice-answer">{current.pair.english}</p>}
              </div>
            )}

            {selfGrade && phase === "prompt" && (
              <button className="btn primary" onClick={() => void reveal()}>Xem đáp án</button>
            )}
            {selfGrade && phase === "answer" && (
              <>
                <p className="practice-answer">{current.pair.english}</p>
                <div className="card-actions">
                  <button className="btn primary" onClick={() => grade(true)}>Nhớ</button>
                  <button className="btn" onClick={() => grade(false)}>Chưa nhớ</button>
                </div>
              </>
            )}
            {!selfGrade && <p className="hint">Nói câu tiếng Anh sau khi nghe câu tiếng Việt. Nên dùng tai nghe.</p>}
          </div>
        )}
      </div>
    </section>
  );
}

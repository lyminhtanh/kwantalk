"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { t, tx } from "@/lib/i18n";
import { dueCount, dueQueue, overdueDueCount, scheduleItems } from "@/lib/review-schedule";
import { SESSION_SIZE } from "@/lib/review";
import { readPracticePrefs } from "@/lib/practice-prefs";
import { byLastListenedDesc } from "@/lib/lessons";
import { useLessons } from "./providers";
import { SkeletonCard } from "./skeleton";
import { LessonVisualPreview } from "./sentence-rich";

export default function Home() {
  const { store, hydrated, openLesson, playLesson, playDifficult, playReviewItems, uiLang } = useLessons();
  // ADR 0061: same dueCount/null source as the schedule tab badge (ADR 0054)
  // and the Lịch ôn hero line (ADR 0052) — refreshed on the minute.
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today is only known on the client
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const todayDueCount = nowMs === null ? 0 : dueCount(store, nowMs);
  // ADR 0067: count only feeds the "includes overdue sentences" subline.
  const overdueCount = nowMs === null ? 0 : overdueDueCount(store, nowMs);
  // ADR 0095: same Ôn ngay mechanism as Lịch ôn (ADR 0094) — dueQueue capped at
  // the chosen session size, oldest first, played via playReviewItems.
  const [sessionSize, setSessionSize] = useState(SESSION_SIZE);
  useEffect(() => {
    const read = () => setSessionSize(readPracticePrefs().sessionSize);
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, []);
  const playCount = nowMs === null ? 0 : Math.min(sessionSize, dueQueue(scheduleItems(store), nowMs).length);
  const playItems = nowMs === null ? [] : dueQueue(scheduleItems(store), nowMs).slice(0, playCount).map((item) => ({ lessonId: item.lessonId, pairId: item.pair.id }));
  const difficultLessons = store.lessons.filter((lesson) => lesson.pairs.some((pair) => pair.difficult));
  const difficultCount = difficultLessons.reduce((total, lesson) => total + lesson.pairs.filter((pair) => pair.difficult).length, 0);
  const sample = store.lessons.find((lesson) => lesson.sample);
  const recent = byLastListenedDesc(store.lessons.filter((lesson) => !lesson.sample)).slice(0, 3);
  // ADR 0052 + 0066 + 0080: in-progress Bài first (most recently listened);
  // when none, the most recently listened completed Bài reopens via Continue
  // (playLesson restarts completed Bài from Câu 1). Bài never listened to
  // (no lastListenedAt) keep reversed store order.
  const listenedDesc = byLastListenedDesc(store.lessons);
  const resumeLesson = listenedDesc.find((lesson) => !lesson.sample && !lesson.completed && lesson.currentIndex > 0 && lesson.pairs.length > 0)
    ?? listenedDesc.find((lesson) => !lesson.sample && lesson.completed && !!lesson.lastListenedAt && lesson.pairs.length > 0);
  const resumeN = resumeLesson ? (resumeLesson.completed ? resumeLesson.pairs.length : resumeLesson.currentIndex + 1) : 0;

  function startSample() {
    if (!sample) return;
    openLesson(sample);
    playLesson(sample);
  }

  function startRecent(lesson: (typeof recent)[number]) {
    openLesson(lesson);
    playLesson(lesson);
  }

  const sampleDoneCta = hydrated && !!sample?.completed && recent.length === 0;

  function startDifficult() {
    const first = difficultLessons[0];
    if (!first) return;
    openLesson(first);
    playDifficult();
  }

  return (
    <>
      <h1 className="page-title">{t(uiLang, "nav.learn")}</h1>
      <p className="page-sub">{t(uiLang, "home.sub")}</p>

      {hydrated && !resumeLesson && recent.length === 0 && sample && !sample.completed && (
        <button type="button" className="btn primary home-first-cta home-start-here" onClick={startSample}>{t(uiLang, "home.startHere")}</button>
      )}

      {hydrated && resumeLesson && (
        <article className="card" data-testid="home-continue" aria-label={t(uiLang, "home.continueLearning")}>
          <h3 className="lesson-card-title">{resumeLesson.title}</h3>
          <p>{tx(uiLang, "home.continueProgress", { n: resumeN, total: resumeLesson.pairs.length })}</p>
          <div className="home-continue-progress-bar" role="progressbar" aria-label={t(uiLang, "home.continueProgressLabel")} aria-valuemin={0} aria-valuemax={resumeLesson.pairs.length} aria-valuenow={resumeLesson.completed ? resumeLesson.pairs.length : resumeLesson.currentIndex} aria-valuetext={tx(uiLang, "home.continueProgress", { n: resumeN, total: resumeLesson.pairs.length })} data-testid="home-continue-progress-bar">
            <span style={{ width: `${resumeLesson.pairs.length ? Math.round(((resumeLesson.completed ? resumeLesson.pairs.length : resumeLesson.currentIndex) / resumeLesson.pairs.length) * 100) : 0}%` }} />
          </div>
          <LessonVisualPreview lesson={resumeLesson} />
          {resumeLesson.completed && <p className="muted" data-testid="home-continue-done-note">{t(uiLang, "home.continueDoneNote")}</p>}
          <button type="button" className="btn primary home-first-cta" onClick={() => startRecent(resumeLesson)}>{resumeLesson.completed ? t(uiLang, "player.listenAgainFromStart") : t(uiLang, "home.continueLearning")}</button>
        </article>
      )}

      {/* ADR 0063: priority order — continue, today, difficult, sample/recent; only the top task gets .primary. */}
      {hydrated && todayDueCount > 0 && (
        <section className="home-today" data-testid="home-today-due" aria-label={t(uiLang, "nav.schedule")}>
          <p className="home-today-line" data-testid="home-today-line" role="status">{tx(uiLang, "home.todayDue", { count: todayDueCount })}</p>
          {overdueCount > 0 && <p className="due-overdue-note" data-testid="home-overdue-note">{t(uiLang, "due.includesOverdue")}</p>}
          <button type="button" className={resumeLesson || recent.length === 0 ? "btn home-today-btn" : "btn primary home-today-btn"} data-testid="home-today-review-now" onClick={() => playReviewItems(playItems)}>{tx(uiLang, "schedule.reviewNowCount", { n: playCount })}</button>
        </section>
      )}

      {!hydrated && (
        <div className="home-skeleton" data-testid="home-skeleton" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {hydrated && difficultCount > 0 && (
        <p className="home-secondary-line" data-testid="home-difficult-line">
          <button type="button" className="text-link-touch home-secondary-link" data-testid="hard-count" aria-label={t(uiLang, "home.reviewDifficultAria")} onClick={startDifficult}>{tx(uiLang, "home.reviewDifficult", { count: difficultCount })}</button>{" "}
          <span className="practice-card-sub">{t(uiLang, "home.difficultHint")}</span>
        </p>
      )}

      {hydrated && sample && !sample.completed && !store.lessons.some((lesson) => !lesson.sample) && (
        <p className="home-secondary-line" aria-label={t(uiLang, "home.sample")} data-testid="sample-lesson">
          <button type="button" className="play-fab play-fab-wide home-secondary-btn home-sample-play" onClick={startSample} aria-label={t(uiLang, "home.samplePlay")}><span aria-hidden="true">▶</span><span className="play-fab-word" aria-hidden="true">{t(uiLang, "home.samplePlay")}</span></button>{" "}
          <span className="muted">{tx(uiLang, "home.sampleSub", { count: sample.pairs.length })}</span>
        </p>
      )}

      <div className="section-head"><h2>{t(uiLang, "home.yourLessons")}</h2><Link href="/my-lessons" className="muted text-link-touch" data-testid="home-view-all">{t(uiLang, "home.viewAll")}</Link></div>
      {sampleDoneCta && (
        <article className="card empty" data-testid="sample-done-cta">
          <h3>{t(uiLang, "home.sampleDoneTitle")}</h3>
          <p>{t(uiLang, "home.sampleDoneSub")}</p>
          <Link href="/import" className="btn primary home-first-cta">{t(uiLang, "home.createYours")}</Link>
        </article>
      )}
      {hydrated && recent.length === 0 && !sampleDoneCta && (
        <div className="card empty">{t(uiLang, "home.noOwnLessons")} <Link href="/import" className="text-link-touch" data-testid="home-create-first"><strong>{t(uiLang, "home.createFirst")}</strong></Link></div>
      )}
      {recent.map((lesson) => (
        <article key={lesson.id} className="card card-row qe-lesson-card" data-testid="recent-lesson">
          <span className="cover qe-cover">{lesson.title.trim().charAt(0).toUpperCase() || "K"}</span>
          <div className="card-main qe-card-main">
            <h3 className="lesson-card-title qe-title">{lesson.title}</h3>
            <p className="qe-meta">{tx(uiLang, "card.sentences", { count: lesson.pairs.length })} · {lesson.completed ? t(uiLang, "card.completed") : tx(uiLang, "home.atSentence", { n: lesson.currentIndex + 1 })}</p>
            <LessonVisualPreview lesson={lesson} />
            <Link href="/my-lessons" className="muted home-recent-details">{t(uiLang, "home.recentDetails")} ›</Link>
          </div>
          <button type="button" className="play-fab play-fab-labelled" onClick={() => startRecent(lesson)} aria-label={tx(uiLang, "home.recentPlayAria", { title: lesson.title })}><span aria-hidden="true">▶</span><span className="play-fab-word" aria-hidden="true">{t(uiLang, "player.play")}</span></button>
        </article>
      ))}
    </>
  );
}

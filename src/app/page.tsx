"use client";

import Link from "next/link";
import { useLessons } from "./providers";

export default function Home() {
  const { store, hydrated, openLesson, playLesson, playDifficult } = useLessons();
  const difficultLessons = store.lessons.filter((lesson) => lesson.pairs.some((pair) => pair.difficult));
  const difficultCount = difficultLessons.reduce((total, lesson) => total + lesson.pairs.filter((pair) => pair.difficult).length, 0);
  const sample = store.lessons.find((lesson) => lesson.sample);
  const recent = [...store.lessons].reverse().filter((lesson) => !lesson.sample).slice(0, 3);

  function startSample() {
    if (!sample) return;
    openLesson(sample);
    playLesson(sample);
  }

  function startDifficult() {
    const first = difficultLessons[0];
    if (!first) return;
    openLesson(first);
    playDifficult();
  }

  return (
    <>
      <h1 className="page-title">Học</h1>
      <p className="page-sub">Nghe. Nghĩ. Nói thành lời.</p>

      {hydrated && difficultCount > 0 && (
        <article className="card practice-card" aria-label="Ôn câu khó">
          <div className="card-row">
            <span className="cover big" aria-hidden="true">↻</span>
            <div className="card-main">
              <h3 data-testid="hard-count">{`Ôn ${difficultCount} câu khó`}</h3>
              <p>Phát như một Bài tạm. Bấm Ổn một lần thì câu rời danh sách.</p>
            </div>
          </div>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={startDifficult}>Bắt đầu ôn</button>
          </div>
        </article>
      )}

      {hydrated && sample && !sample.completed && (
        <article className="card" aria-label="Bài mẫu" data-testid="sample-lesson">
          <div className="card-row">
            <span className="cover big" aria-hidden="true">01</span>
            <div className="card-main">
              <h3>Bài mẫu</h3>
              <p>{sample.pairs.length} câu · Nghe rồi nói lại thành lời.</p>
            </div>
            <button type="button" className="play-fab" style={{ width: 56, height: 56, fontSize: 22 }} onClick={startSample} aria-label="Nghe thử">▶</button>
          </div>
        </article>
      )}

      <div className="section-head"><h2>Bài của bạn</h2><Link href="/my-lessons" className="muted">Xem tất cả</Link></div>
      <p className="section-sub">Tiếp tục nơi bạn dừng</p>
      {hydrated && recent.length === 0 && (
        <div className="card empty">Chưa có bài riêng. <Link href="/import"><strong>Tạo bài đầu tiên</strong></Link></div>
      )}
      {recent.map((lesson) => (
        <button key={lesson.id} type="button" className="card card-row" style={{ width: "100%", textAlign: "left" }} onClick={() => openLesson(lesson)}>
          <span className="cover">{lesson.title.trim().charAt(0).toUpperCase() || "K"}</span>
          <span className="card-main">
            <h3>{lesson.title}</h3>
            <p>{lesson.pairs.length} câu · {lesson.completed ? "đã hoàn thành" : `câu ${lesson.currentIndex + 1}`}</p>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      ))}
    </>
  );
}

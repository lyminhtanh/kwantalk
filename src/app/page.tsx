"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ENGINES } from "@/lib/speech";
import { PracticeCard } from "./practice";
import { useLessons } from "./providers";

function cancelSpeech() {
  for (const engine of ENGINES) engine.cancel();
}

const segments = [
  { locale: "vi-VN", text: "Tôi muốn một tách cà phê." },
  { locale: "en-US", text: "I would like a cup of coffee." },
  { locale: "en-US", text: "I would like a cup of coffee, please." },
  { locale: "vi-VN", text: "Hãy nói lại bằng tiếng Anh." },
];

function SampleLesson() {
  const { pauseScale, speakText } = useLessons();
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showText, setShowText] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const run = useRef(0);

  useEffect(() => () => {
    run.current += 1;
    cancelSpeech();
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function stop() {
    run.current += 1;
    cancelSpeech();
    if (timer.current) clearTimeout(timer.current);
    setPlaying(false);
  }

  function speakAt(index: number) {
    if (index >= segments.length) {
      setPlaying(false);
      setCurrent(0);
      return;
    }
    setCurrent(index);
    const myRun = run.current;
    speakText(segments[index].text, segments[index].locale)
      .then(() => {
        if (run.current !== myRun) return;
        timer.current = setTimeout(() => speakAt(index + 1), 3000 * pauseScale);
      })
      .catch(() => {
        if (run.current === myRun) setPlaying(false);
      });
  }

  function toggle() {
    if (playing) return stop();
    setPlaying(true);
    speakAt(current);
  }

  return (
    <article className="card" aria-label="Bài nghe thử">
      <div className="card-row">
        <span className="cover big" aria-hidden="true">01</span>
        <div className="card-main">
          <h3>Làm quen</h3>
          <p>Bài nghe thử · 4 câu</p>
          <p>{showText ? segments[current].text : "Nghe rồi nói lại thành lời."}</p>
        </div>
        <button className="play-fab" style={{ width: 56, height: 56, fontSize: 22 }} onClick={toggle} aria-label={playing ? "Tạm dừng bài nghe thử" : "Nghe thử"}>{playing ? "❚❚" : "▶"}</button>
      </div>
      <div className="bar" role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={current + 1}><span style={{ width: `${((current + 1) / 4) * 100}%` }} /></div>
      <div className="card-actions">
        <button className="btn" onClick={() => setShowText((value) => !value)}>{showText ? "Ẩn câu" : "Xem câu"}</button>
      </div>
    </article>
  );
}

export default function Home() {
  const { store, hydrated, openLesson } = useLessons();
  const recent = [...store.lessons].reverse().slice(0, 3);
  return (
    <>
      <h1 className="page-title">Học</h1>
      <p className="page-sub">Nghe. Nghĩ. Nói thành lời.</p>

      <PracticeCard />

      <div className="section-head"><h2>Gợi ý hôm nay</h2></div>
      <p className="section-sub">Một bài nghe thử để bắt đầu</p>
      <SampleLesson />

      <div className="section-head"><h2>Bài của bạn</h2><Link href="/my-lessons" className="muted">Xem tất cả</Link></div>
      <p className="section-sub">Tiếp tục nơi bạn dừng</p>
      {hydrated && recent.length === 0 && (
        <div className="card empty">Chưa có bài riêng. <Link href="/import"><strong>Tạo bài đầu tiên</strong></Link></div>
      )}
      {recent.map((lesson) => (
        <button key={lesson.id} className="card card-row" style={{ width: "100%", textAlign: "left" }} onClick={() => openLesson(lesson)}>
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

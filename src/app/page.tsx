"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

const segments = [
  { speaker: "Hướng dẫn", locale: "vi-VN", text: "Tôi muốn một tách cà phê." },
  { speaker: "English", locale: "en-US", text: "I would like a cup of coffee." },
  { speaker: "English", locale: "en-US", text: "I would like a cup of coffee, please." },
  { speaker: "Hướng dẫn", locale: "vi-VN", text: "Hãy nói lại bằng tiếng Anh." },
];

export default function Home() {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showText, setShowText] = useState(false);
  const [pauseSeconds, setPauseSeconds] = useState(3);
  const [hardSegments, setHardSegments] = useState<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("Service worker registration failed", error);
      });
    }

    return () => {
      window.speechSynthesis.cancel();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function speak(index: number) {
    if (index >= segments.length) {
      setPlaying(false);
      setCurrent(0);
      return;
    }

    setCurrent(index);
    const utterance = new SpeechSynthesisUtterance(segments[index].text);
    utterance.lang = segments[index].locale;
    utterance.onend = () => {
      timer.current = setTimeout(() => speak(index + 1), pauseSeconds * 1000);
    };
    utterance.onerror = () => setPlaying(false);
    window.speechSynthesis.speak(utterance);
  }

  function togglePlayback() {
    if (playing) {
      window.speechSynthesis.cancel();
      if (timer.current) clearTimeout(timer.current);
      setPlaying(false);
      return;
    }

    setPlaying(true);
    speak(current);
  }

  function moveSegment(direction: number) {
    window.speechSynthesis.cancel();
    if (timer.current) clearTimeout(timer.current);
    const next = Math.min(segments.length - 1, Math.max(0, current + direction));
    setCurrent(next);
    if (playing) speak(next);
  }

  function toggleHard() {
    setHardSegments((items) =>
      items.includes(current)
        ? items.filter((item) => item !== current)
        : [...items, current],
    );
  }

  const progress = ((current + 1) / segments.length) * 100;
  const currentIsHard = hardSegments.includes(current);

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Pimsleur home">
          <span className="brand-mark">P</span>
          <span>pimsleur</span>
        </Link>
        <Link className="my-lessons-link" href="/my-lessons">Bài của tôi</Link>
        <button className="profile-button" aria-label="Tài khoản">
          A
        </button>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <p className="eyebrow">TIẾNG ANH · A0–A1</p>
          <h1>Chào buổi học.</h1>
          <p className="sidebar-copy">Nghe. Nghĩ. Nói thành lời.</p>

          <div className="course-card">
            <div className="course-icon" aria-hidden="true">01</div>
            <div>
              <span className="eyebrow">LEVEL 1</span>
              <h2>Bắt đầu giao tiếp</h2>
            </div>
          </div>

          <div className="lesson-heading">
            <span>BÀI HỌC</span>
            <span>0 / 30</span>
          </div>
          <div className="lesson-list">
            <button className="lesson-item selected">
              <span className="lesson-number">01</span>
              <span><strong>Làm quen</strong><small>Chào hỏi và giới thiệu</small></span>
              <span className="lesson-arrow">›</span>
            </button>
            <button className="lesson-item locked" disabled>
              <span className="lesson-number">02</span>
              <span><strong>Ở quán cà phê</strong><small>12 phút</small></span>
              <span className="lock" aria-label="Chưa mở khóa">⌑</span>
            </button>
            <button className="lesson-item locked" disabled>
              <span className="lesson-number">03</span>
              <span><strong>Hỏi đường</strong><small>14 phút</small></span>
              <span className="lock" aria-label="Chưa mở khóa">⌑</span>
            </button>
          </div>
          <p className="coming-soon">30 bài học đang được chuẩn bị.</p>
        </aside>

        <section className="player-area" aria-label="Trình phát bài học">
          <div className="player-topline">
            <span className="lesson-tag">BÀI 01</span>
            <span className="duration">NGHE THỬ · 4 CÂU</span>
          </div>

          <div className="listen-card">
            <div className="sound-art" aria-hidden="true">
              <span className="sound-ring ring-one" />
              <span className="sound-ring ring-two" />
              <span className="sound-core">♫</span>
            </div>
            <p className="listen-label">{segments[current].speaker.toUpperCase()}</p>
            <p className="listen-hint">
              {showText ? segments[current].text : "Hãy nghe và trả lời thành lời"}
            </p>
            <div className="segment-count">CÂU {String(current + 1).padStart(2, "0")} / 04</div>
          </div>

          <div className="progress-wrap">
            <div className="progress-meta"><span>Bài làm quen</span><span>{current + 1} / 4</span></div>
            <div className="progress-track" role="progressbar" aria-valuenow={current + 1} aria-valuemin={1} aria-valuemax={4}>
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>

          <div className="controls">
            <button className="icon-button" onClick={() => moveSegment(-1)} aria-label="Câu trước">↶</button>
            <button className="play-button" onClick={togglePlayback} aria-label={playing ? "Tạm dừng" : "Nghe thử"}>
              {playing ? "Ⅱ" : "▶"}
            </button>
            <button className="icon-button" onClick={() => moveSegment(1)} aria-label="Câu tiếp">↷</button>
          </div>

          <div className="player-actions">
            <button className={`text-action ${currentIsHard ? "active" : ""}`} onClick={toggleHard}>
              <span aria-hidden="true">{currentIsHard ? "★" : "☆"}</span>
              {currentIsHard ? "Đã đánh dấu câu khó" : "Đánh dấu câu khó"}
            </button>
            <button className="text-action" onClick={() => setShowText((value) => !value)}>
              {showText ? "Ẩn câu" : "Xem câu"}
            </button>
          </div>

          <div className="pause-control">
            <span>Thời gian trả lời</span>
            <div className="pause-stepper">
              <button onClick={() => setPauseSeconds((value) => Math.max(1, value - 1))} aria-label="Giảm thời gian">−</button>
              <strong>{pauseSeconds}s</strong>
              <button onClick={() => setPauseSeconds((value) => Math.min(8, value + 1))} aria-label="Tăng thời gian">+</button>
            </div>
          </div>
          <p className="voice-note">Bản nghe thử dùng giọng đọc sẵn có trên trình duyệt.</p>
        </section>
      </div>
    </main>
  );
}

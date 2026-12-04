"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect } from "react";
import { useOnline } from "@/lib/online";
import { withDifficult } from "@/lib/review";
import { GuideChat } from "./guide-chat";
import { RATES, useLessons } from "./providers";

const TABS = [
  { href: "/", label: "Học", icon: "⌂" },
  { href: "/import", label: "Nhập", icon: "＋" },
  { href: "/my-lessons", label: "Thư viện", icon: "☰" },
  { href: "/settings", label: "Cài đặt", icon: "⚙" },
];

const LEVEL_LABEL = { correct: "✓ Máy nghe đúng", close: "≈ Gần đúng", wrong: "✗ Chưa đúng", silent: "Không nghe thấy gì" } as const;

function SpeakingFeedback({ lessonId, index }: { lessonId: string; index: number }) {
  const { store, attempt, summary, speaking, patchLesson } = useLessons();
  const lesson = store.lessons.find((item) => item.id === lessonId);
  const pair = lesson?.pairs[index];
  if (!lesson || !pair) return null;
  const shown = attempt && attempt.lessonId === lessonId && attempt.pairIndex === index ? attempt.result : null;
  if (speaking === "off" && !summary && !pair.stats && !shown) return null;
  return (
    <div className="speaking" data-testid="speaking-feedback">
      {lesson.completed && summary && <p className="speaking-summary" data-testid="speaking-summary">Bạn nói đúng {summary.correct}/{summary.total} câu.</p>}
      {shown && (
        <>
          <p className={`speaking-level ${shown.level}`}>{LEVEL_LABEL[shown.level]}</p>
          {shown.level !== "silent" && <p>Máy nghe: “{shown.heard}”</p>}
          <p className="speaking-words" aria-label="Các từ của câu đúng">
            {shown.marks.map((mark, position) => <span key={position} className={mark.ok ? "ok" : "miss"}>{mark.word} </span>)}
          </p>
          {(shown.level === "wrong" || shown.level === "close") && !pair.difficult && (
            <button className="btn" onClick={() => patchLesson(lessonId, (item) => ({ ...item, pairs: item.pairs.map((value, position) => (position === index ? withDifficult(value, true) : value)) }))}>Đánh dấu khó</button>
          )}
        </>
      )}
      {pair.stats && <p className="hint">Tốt nhất {Math.round(pair.stats.best * 100)}% · {pair.stats.attempts} lần thử</p>}
    </div>
  );
}

function PlayerSheet() {
  const { store, activeId, playing, setSheetOpen, playLesson, stopPlayback, skip, goTo, rate, setRate, patchLesson } = useLessons();
  const lesson = store.lessons.find((item) => item.id === activeId);
  if (!lesson) return null;
  const isPlaying = playing?.kind === "lesson" && playing.lessonId === lesson.id;
  const index = isPlaying ? playing.pairIndex : lesson.currentIndex;
  const pair = lesson.pairs[index];
  const percent = lesson.pairs.length ? ((index + 1) / lesson.pairs.length) * 100 : 0;

  function cycleRate() {
    const next = RATES[(RATES.indexOf(rate as (typeof RATES)[number]) + 1) % RATES.length];
    setRate(next);
  }

  return (
    <section className="sheet" role="dialog" aria-label={`Trình phát: ${lesson.title}`}>
      <div className="sheet-inner">
        <div className="sheet-top">
          <button className="icon-btn" aria-label="Đóng" onClick={() => setSheetOpen(false)}>⌄</button>
          {pair && (
            <button
              className="icon-btn"
              aria-pressed={pair.difficult}
              aria-label={pair.difficult ? "Bỏ đánh dấu câu hiện tại" : "Đánh dấu câu hiện tại là khó"}
              onClick={() => patchLesson(lesson.id, (item) => ({
                ...item,
                pairs: item.pairs.map((value, position) => (position === index ? withDifficult(value, !value.difficult) : value)),
              }))}
            >{pair.difficult ? "★" : "☆"}</button>
          )}
        </div>
        <h2>{lesson.title}</h2>
        <p className="sheet-meta">{lesson.pairs.length} câu · {lesson.completed ? "đã hoàn thành" : `đang ở câu ${index + 1}`}</p>
        <SpeakingFeedback lessonId={lesson.id} index={index} />

        <div className="script" aria-label="Nội dung bài">
          {lesson.pairs.map((value, position) => (
            <div className={`pair ${position === index ? "current" : ""}`} key={value.id} aria-current={position === index ? "true" : undefined}>
              <button className="line vi" onClick={() => goTo(position)}>{value.vietnamese}</button>
              <span className="line cue">Nghỉ để trả lời</span>
              <button className="line" onClick={() => goTo(position)}>{value.english}</button>
            </div>
          ))}
        </div>

        <div className="seek" role="progressbar" aria-valuemin={1} aria-valuemax={lesson.pairs.length} aria-valuenow={index + 1}><span style={{ width: `${percent}%` }} /></div>
        <div className="seek-meta"><span>Câu {index + 1}</span><span>{lesson.pairs.length} câu</span></div>

        <div className="transport">
          <button className="speed" aria-label={`Tốc độ ${rate}x`} onClick={cycleRate}>{rate}x</button>
          <button className="icon-btn" aria-label="Câu trước" onClick={() => skip(-1)} disabled={index === 0}>⏮</button>
          {isPlaying
            ? <button className="play-fab" aria-label="Tạm dừng" onClick={stopPlayback}>❚❚</button>
            : <button className="play-fab" aria-label={lesson.completed ? "Học lại" : "Phát"} onClick={() => playLesson(lesson)}>▶</button>}
          <button className="icon-btn" aria-label="Câu sau" onClick={() => skip(1)} disabled={index >= lesson.pairs.length - 1}>⏭</button>
          <span style={{ width: 52 }} />
        </div>
      </div>
    </section>
  );
}

function MiniPlayer() {
  const { store, activeId, playing, sheetOpen, setSheetOpen, playLesson, stopPlayback } = useLessons();
  const lesson = store.lessons.find((item) => item.id === activeId);
  if (!lesson || sheetOpen) return null;
  const isPlaying = playing?.kind === "lesson" && playing.lessonId === lesson.id;
  const index = isPlaying ? playing.pairIndex : lesson.currentIndex;
  return (
    <div className="mini" data-testid="mini-player">
      <button className="mini-open" aria-label={`Mở trình phát ${lesson.title}`} onClick={() => setSheetOpen(true)}>
        <span className="cover">{lesson.title.trim().charAt(0).toUpperCase() || "K"}</span>
        <span className="mini-text"><strong>{lesson.title}</strong><small>Câu {index + 1}/{lesson.pairs.length}</small></span>
      </button>
      {isPlaying
        ? <button className="icon-btn" aria-label="Tạm dừng nhanh" onClick={stopPlayback}>❚❚</button>
        : <button className="icon-btn" aria-label="Phát nhanh" onClick={() => playLesson(lesson)}>▶</button>}
    </div>
  );
}

export function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { notice, removed, undoRemove, sheetOpen, activeId } = useLessons();
  const online = useOnline();

  useEffect(() => {
    if (online) navigator.serviceWorker?.controller?.postMessage("refresh-shell");
  }, [online]);

  return (
    <>
      {!online && <div className="offline-bar" role="status">Đang ngoại tuyến. Bài học, giọng đã lưu và nhận dạng trên máy vẫn dùng được.</div>}
      <main className="shell">{children}</main>
      <MiniPlayer />
      <GuideChat />
      <nav className="tabbar" aria-label="Điều hướng chính">
        {TABS.map((tab) => (
          <Link key={tab.href} href={tab.href} className="tab" aria-current={pathname === tab.href ? "page" : undefined}>
            <span className="tab-icon" aria-hidden="true">{tab.icon}</span>
            <span>{tab.label}</span>
          </Link>
        ))}
      </nav>
      {sheetOpen && activeId && <PlayerSheet />}
      {removed && <div className="toast second" role="status">Đã xóa một câu. <button onClick={undoRemove}>Hoàn tác</button></div>}
      {notice && <div className="toast" role="status">{notice}</div>}
    </>
  );
}

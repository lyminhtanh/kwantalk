"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect } from "react";
import { useOnline } from "@/lib/online";
import { PAUSE_PRESETS } from "@/lib/lessons";
import { RATES, useLessons } from "./providers";

const TABS = [
  { href: "/", label: "Học", icon: "⌂" },
  { href: "/my-lessons", label: "Thư viện", icon: "☰" },
];

const LEVEL_LABEL = { correct: "✓ Máy nghe đúng", close: "≈ Gần đúng", wrong: "✗ Chưa đúng", silent: "Không nghe thấy gì" } as const;

function SpeakingFeedback({ lessonId, index }: { lessonId: string; index: number }) {
  const { store, attempt, summary, speaking } = useLessons();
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
        </>
      )}
      {pair.stats && <p className="hint">Tốt nhất {Math.round(pair.stats.best * 100)}% · {pair.stats.attempts} lần thử</p>}
    </div>
  );
}

function PlayerSheet() {
  const { store, activeId, playing, revealed, gradeCurrent, setSheetOpen, playLesson, stopPlayback, skip, goTo, rate, setRate, practiceOrder, setPracticeOrder, pauseScale, setPauseScale } = useLessons();
  const lesson = store.lessons.find((item) => item.id === activeId);
  if (!lesson) return null;
  const isPlaying = Boolean(playing && playing.lessonId === lesson.id && (playing.kind === "lesson" || playing.kind === "difficult"));
  const index = isPlaying && playing ? playing.pairIndex : lesson.currentIndex;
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
          <div className="chips" role="radiogroup" aria-label="Thứ tự luyện">
            <button type="button" role="radio" aria-checked={practiceOrder === "vi-first"} className="chip" onClick={() => setPracticeOrder("vi-first")}>Việt trước</button>
            <button type="button" role="radio" aria-checked={practiceOrder === "en-first"} className="chip" onClick={() => setPracticeOrder("en-first")}>Anh trước</button>
          </div>
        </div>
        <h2>{lesson.title}</h2>
        <p className="sheet-meta">{lesson.pairs.length} câu · {lesson.completed ? "đã hoàn thành" : `đang ở câu ${index + 1}`}</p>
        <SpeakingFeedback lessonId={lesson.id} index={index} />
        {lesson.sample && lesson.completed && !isPlaying && (
          <div className="card-actions">
            <Link className="btn primary" href="/import" onClick={() => setSheetOpen(false)}>Dán đoạn tiếng Anh của bạn</Link>
          </div>
        )}

        <div className="script" aria-label="Nội dung bài">
          {lesson.pairs.map((value, position) => {
            const isCurrent = position === index;
            const hideAll = isPlaying && isCurrent && !revealed && practiceOrder === "en-first";
            const hideEn = isPlaying && isCurrent && !revealed && practiceOrder === "vi-first";
            return (
              <div className={`pair ${isCurrent ? "current" : ""}`} key={value.id} aria-current={isCurrent ? "true" : undefined}>
                {hideAll ? (
                  <span className="line cue" aria-hidden="true">•••</span>
                ) : (
                  <>
                    <button className="line vi" onClick={() => goTo(position)}>{value.vietnamese.trim() || "Chưa có bản dịch"}</button>
                    <span className="line cue">Nghỉ để trả lời</span>
                    {hideEn ? <span className="line" aria-hidden="true">•••</span> : <button className="line" onClick={() => goTo(position)}>{value.english}</button>}
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div className="seek" role="progressbar" aria-valuemin={1} aria-valuemax={lesson.pairs.length} aria-valuenow={index + 1}><span style={{ width: `${percent}%` }} /></div>
        <div className="seek-meta"><span>Câu {index + 1}</span><span>{lesson.pairs.length} câu</span></div>

        {isPlaying && revealed && (
          <div className="card-actions" data-testid="self-grade">
            <button type="button" className="btn primary" onClick={() => gradeCurrent(true)}>Ổn</button>
            <button type="button" className="btn" onClick={() => gradeCurrent(false)}>Chưa ổn</button>
          </div>
        )}

        <div className="chips" role="radiogroup" aria-label="Khoảng nói">
          {PAUSE_PRESETS.map((value, presetIndex) => (
            <button key={value} type="button" role="radio" aria-checked={pauseScale === value} className="chip" onClick={() => setPauseScale(value)}>{["Ngắn", "Vừa", "Dài"][presetIndex]}</button>
          ))}
        </div>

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
      <main className="shell">
        <div className="topbar">
          {pathname !== "/import" && <Link className="btn" href="/import">＋ Thêm bài</Link>}
          {pathname !== "/settings" && (
            <Link className="icon-btn" href="/settings" aria-label="Cài đặt">⚙</Link>
          )}
        </div>
        {children}
      </main>
      <MiniPlayer />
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

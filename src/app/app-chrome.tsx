"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect, useRef } from "react";
import { useOnline } from "@/lib/online";
import { PAUSE_PRESETS } from "@/lib/lessons";
import { GuideChat } from "./guide-chat";
import { GRADE_WINDOW_MS, RATES, useLessons } from "./providers";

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

function PlayerStage() {
  const { store, activeId, playing, playPhase, pauseMsCurrent, playEnded, gradeCurrent, gradeHeld, gradeCycle, holdGrade, skipPause, replayCurrent, setSheetOpen, playLesson, stopPlayback, rate, setRate, practiceOrder, setPracticeOrder, pauseScale, setPauseScale } = useLessons();
  const holdTimer = useRef<number | null>(null);
  const lesson = store.lessons.find((item) => item.id === activeId);
  if (!lesson) return null;
  const isPlaying = Boolean(playing && playing.lessonId === lesson.id);
  const index = isPlaying && playing ? playing.pairIndex : lesson.currentIndex;
  const pair = lesson.pairs[index];
  const hasVietnamese = Boolean(pair?.vietnamese.trim());
  const ended = playEnded && playEnded.lessonId === lesson.id && !playing ? playEnded : null;
  const hardLeft = store.lessons.reduce((total, item) => total + item.pairs.filter((itemPair) => itemPair.difficult).length, 0);

  function exit() {
    stopPlayback();
    setSheetOpen(false);
  }

  function cycleRate() {
    const next = RATES[(RATES.indexOf(rate as (typeof RATES)[number]) + 1) % RATES.length];
    setRate(next);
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
  if (ended) {
    body = (
      <>
        <h2 className="stage-done">Xong rồi</h2>
        <p className="muted">{ended.ok} câu ổn, {ended.no} câu chưa ổn{ended.skipped > 0 ? `, bỏ qua ${ended.skipped} câu` : ""}{ended.kind === "difficult" ? `. Còn ${hardLeft} câu khó.` : ""}</p>
        <SpeakingFeedback lessonId={lesson.id} index={ended.pairIndex} />
      </>
    );
  } else if (!pair) {
    body = <p className="muted">Bài này chưa có câu nào.</p>;
  } else if (isPlaying && playPhase === "listen") {
    body = (
      <>
        <div className="wave" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        <p className="muted">Nghe…</p>
      </>
    );
  } else if (isPlaying && playPhase === "speak") {
    body = (
      <>
        <svg key={`${lesson.id}-${index}`} className="ring" viewBox="0 0 120 120" aria-hidden="true">
          <circle className="trk" cx="60" cy="60" r="52" />
          <circle className="prg" cx="60" cy="60" r="52" style={{ animationDuration: `${pauseMsCurrent}ms` }} />
        </svg>
        <p className="muted">Nói thành lời</p>
        <button type="button" className="btn" style={{ width: "auto", padding: "10px 24px" }} onClick={skipPause}>Xong rồi</button>
      </>
    );
  } else {
    body = (
      <>
        <div
          className="holdable"
          data-testid="hold-to-read"
          onPointerDown={beginHold}
          onPointerUp={clearHoldTimer}
          onPointerLeave={clearHoldTimer}
          onPointerCancel={clearHoldTimer}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="stage-en">{pair.english}</div>
          <div className="stage-vi">{pair.vietnamese.trim() ? pair.vietnamese : <small>Chưa có bản dịch</small>}</div>
        </div>
        <SpeakingFeedback lessonId={lesson.id} index={index} />
        {isPlaying && playPhase === "reveal" ? (
          <>
            <svg key={`${lesson.id}-${index}-${gradeCycle}`} className="ring grade-ring" viewBox="0 0 120 120" role="img" aria-label={gradeHeld ? "Đã giữ lâu, không đếm nữa" : "Đang đếm sang câu tiếp"}>
              <circle className="trk" cx="60" cy="60" r="52" />
              <circle className="prg" cx="60" cy="60" r="52" style={{ animationDuration: `${GRADE_WINDOW_MS}ms`, animationPlayState: gradeHeld ? "paused" : "running" }} />
            </svg>
            <button type="button" className="icon-btn" aria-label="Nghe lại" onClick={replayCurrent}>↻</button>
            <div className="card-actions self-grade-row" data-testid="self-grade">
              <button type="button" className="btn" onClick={() => gradeCurrent(false)}>Chưa ổn</button>
              <button type="button" className="btn primary" onClick={() => gradeCurrent(true)}>Ổn</button>
            </div>
            <p className="muted hold-hint">Giữ lâu lên câu Anh để dừng đếm</p>
          </>
        ) : (
          <button type="button" className="play-fab" aria-label={lesson.completed ? "Học lại" : "Phát"} onClick={() => playLesson(lesson)}>▶</button>
        )}
      </>
    );
  }

  return (
    <section className="player-stage" role="dialog" aria-label={`Trình phát: ${lesson.title}`}>
      <div className="player-head">
        <button type="button" className="icon-btn" aria-label="Thoát" onClick={exit}>✕</button>
        <h2>{ended ? lesson.title : `${playing?.kind === "difficult" ? "Ôn câu khó, " : ""}câu ${index + 1}/${lesson.pairs.length}`}</h2>
        <span style={{ width: 40 }} aria-hidden="true" />
      </div>
      <div className="player-body">{body}</div>
      {ended && (
        lesson.sample && ended.kind === "lesson" ? (
          <Link className="btn primary" href="/import" onClick={() => setSheetOpen(false)}>Dán đoạn tiếng Anh của bạn</Link>
        ) : (
          <button type="button" className="btn primary" onClick={exit}>Về trang Học</button>
        )
      )}
      {ended && ended.kind === "lesson" && (
        <button type="button" className="btn loop-cta" onClick={() => playLesson(lesson, 0)}>Nghe lại từ đầu</button>
      )}
      {!ended && (
        <>
          <div className="chips player-mode" role="radiogroup" aria-label="Thứ tự luyện">
            <button type="button" role="radio" aria-checked={practiceOrder === "vi-first" && hasVietnamese} disabled={!hasVietnamese} className="chip" onClick={() => setPracticeOrder("vi-first")}>Việt trước</button>
            <button type="button" role="radio" aria-checked={practiceOrder === "en-first" || !hasVietnamese} className="chip" onClick={() => setPracticeOrder("en-first")}>Anh trước</button>
          </div>
          <div className="player-ctl">
            <div className="chips" role="radiogroup" aria-label="Khoảng nói">
              <span className="muted" aria-hidden="true">Khoảng nói</span>
              {PAUSE_PRESETS.map((value, presetIndex) => (
                <button key={value} type="button" role="radio" aria-checked={pauseScale === value} className="chip" onClick={() => setPauseScale(value)}>{["Ngắn", "Vừa", "Dài"][presetIndex]}</button>
              ))}
            </div>
            <button type="button" className="chip" aria-label={`Tốc độ ${rate}x`} onClick={cycleRate}>{rate}×</button>
          </div>
        </>
      )}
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
  const { notice, removed, undoRemove, sheetOpen, activeId, store } = useLessons();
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
      <div hidden={sheetOpen} className={activeId && !sheetOpen && store.lessons.some((lesson) => lesson.id === activeId) ? "guide-above-mini" : undefined}>
        <GuideChat />
      </div>
      <nav className="tabbar" aria-label="Điều hướng chính">
        {TABS.map((tab) => (
          <Link key={tab.href} href={tab.href} className="tab" aria-current={pathname === tab.href ? "page" : undefined}>
            <span className="tab-icon" aria-hidden="true">{tab.icon}</span>
            <span>{tab.label}</span>
          </Link>
        ))}
      </nav>
      {sheetOpen && activeId && <PlayerStage />}
      {removed && <div className="toast second" role="status">Đã xóa một câu. <button onClick={undoRemove}>Hoàn tác</button></div>}
      {notice && <div className="toast" role="status">{notice}</div>}
    </>
  );
}

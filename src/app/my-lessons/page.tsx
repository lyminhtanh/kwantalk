"use client";

import { useEffect, useMemo, useState } from "react";
import { deleteAudio, getAudio } from "@/lib/audio-store";
import { prefetchSentences, readCloudConfig } from "@/lib/speech";
import { playSourceAudio, stopSourceAudio } from "@/lib/source-audio";
import { Lesson } from "@/lib/lessons";
import { withDifficult } from "@/lib/review";
import { useLessons } from "../providers";

function LessonCard({ lesson }: { lesson: Lesson }) {
  const { patchLesson, removePair, deleteLesson, playing, openLesson, playLesson, stopPlayback, playOne } = useLessons();
  const [editing, setEditing] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const { setNotice, voices } = useLessons();
  const [canPrefetch, setCanPrefetch] = useState(false);
  const [prefetchProgress, setPrefetchProgress] = useState("");

  useEffect(() => {
    const config = readCloudConfig();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the setting is only known on the client
    setCanPrefetch(config.enabled && config.storeClips && Boolean(config.url) && Boolean(config.key));
  }, []);

  async function prefetchVoice() {
    setPrefetchProgress("0/…");
    try {
      const result = await prefetchSentences(lesson.pairs.map((pair) => pair.english), voices.en, (done, total) => setPrefetchProgress(`${done}/${total}`));
      if (result.stoppedBy === "quota") setNotice(`Hết hạn mức miễn phí hôm nay. Đã tải ${result.fetched} câu, tiếp tục sau 00:00 UTC.`);
      else if (result.stoppedBy === "offline") setNotice(`Đang ngoại tuyến. Đã tải ${result.fetched} câu, tiếp tục khi có mạng.`);
      else if (result.stoppedBy === "error") setNotice(`Không tải hết được. Đã tải ${result.fetched} câu, thử lại sau.`);
      else setNotice(result.fetched ? `Đã tải ${result.fetched} câu. Lần phát sau không tốn hạn mức.` : "Mọi câu của bài này đã được lưu sẵn.");
    } catch (error) {
      console.error("Could not prefetch the voice", error);
      setNotice("Không tải được giọng. Kiểm tra cài đặt giọng đám mây.");
    } finally {
      setPrefetchProgress("");
    }
  }

  useEffect(() => {
    let alive = true;
    getAudio(lesson.id).then((stored) => {
      if (alive) setHasAudio(Boolean(stored));
    }).catch((error: unknown) => console.error("Could not read the recording", error));
    return () => {
      alive = false;
      stopSourceAudio();
    };
  }, [lesson.id]);

  async function playSource(clip?: { startMs: number; endMs: number }) {
    try {
      stopPlayback();
      setSourcePlaying(true);
      const ok = await playSourceAudio(lesson.id, clip, () => setSourcePlaying(false));
      if (!ok) {
        setHasAudio(false);
        setSourcePlaying(false);
      }
    } catch (error) {
      console.error("Could not play the recording", error);
      setNotice("Không phát được bản ghi.");
      setSourcePlaying(false);
    }
  }

  function stopSource() {
    stopSourceAudio();
    setSourcePlaying(false);
  }

  async function removeAudio() {
    if (!window.confirm("Xóa bản ghi âm của bài này? Chữ và bản dịch vẫn giữ.")) return;
    stopSource();
    try {
      await deleteAudio(lesson.id);
      setHasAudio(false);
    } catch (error) {
      console.error("Could not delete the recording", error);
      setNotice("Không xóa được bản ghi.");
    }
  }

  const active = playing?.kind === "lesson" && playing.lessonId === lesson.id;
  const percent = lesson.pairs.length ? ((lesson.completed ? lesson.pairs.length : lesson.currentIndex) / lesson.pairs.length) * 100 : 0;
  const status = lesson.completed ? "đã hoàn thành" : `đang ở câu ${lesson.currentIndex + 1}`;

  function play() {
    openLesson(lesson);
    playLesson(lesson);
  }

  function movePair(index: number, direction: -1 | 1) {
    patchLesson(lesson.id, (item) => {
      const next = index + direction;
      if (next < 0 || next >= item.pairs.length) return item;
      const pairs = [...item.pairs];
      [pairs[index], pairs[next]] = [pairs[next], pairs[index]];
      return { ...item, pairs };
    });
  }

  function editPair(pairId: string, field: "english" | "vietnamese", value: string) {
    patchLesson(lesson.id, (item) => ({
      ...item,
      pairs: item.pairs.map((pair) => {
        if (pair.id !== pairId || pair[field] === value) return pair;
        const edited = { ...pair, [field]: value };
        delete edited.stats;
        delete edited.review;
        delete edited.attempts;
        return edited;
      }),
    }));
  }

  return (
    <article className="card" data-testid={`lesson-${lesson.title}`}>
      <div className="card-row">
        <span className="cover">{lesson.title.trim().charAt(0).toUpperCase() || "K"}</span>
        <div className="card-main">
          <input className="title-input" aria-label="Tên bài" value={lesson.title} onChange={(event) => patchLesson(lesson.id, (item) => ({ ...item, title: event.target.value }))} />
          <p>{lesson.pairs.length} câu · {status}</p>
        </div>
      </div>
      <div className="bar"><span style={{ width: `${percent}%` }} /></div>
      <div className="card-actions">
        {active
          ? <button className="btn primary" onClick={stopPlayback}>Tạm dừng</button>
          : <button className="btn primary" disabled={!lesson.pairs.length} onClick={play}>{lesson.completed ? "Học lại" : lesson.currentIndex > 0 ? "Tiếp tục" : "Phát cả bài"}</button>}
        <button className="btn" onClick={() => openLesson(lesson)}>Mở trình phát</button>
        {hasAudio && (sourcePlaying
          ? <button className="btn" onClick={stopSource}>Dừng bản gốc</button>
          : <button className="btn" onClick={() => void playSource()}>Nghe bản gốc</button>)}
        {hasAudio && <button className="btn" onClick={() => void removeAudio()}>Xóa âm thanh</button>}
        {canPrefetch && <button className="btn" disabled={Boolean(prefetchProgress)} onClick={() => void prefetchVoice()}>{prefetchProgress ? `Đang tải giọng ${prefetchProgress}` : "Tải giọng cho cả bài"}</button>}
        <button className="btn" aria-expanded={editing} onClick={() => setEditing((value) => !value)}>{editing ? "Xong" : "Sửa"}</button>
        <button className="btn danger" onClick={() => deleteLesson(lesson)}>Xóa bài</button>
      </div>

      {editing && (
        <div>
          {lesson.pairs.map((pair, index) => (
            <div className="pair-row" key={pair.id}>
              <span className="pair-index">{index + 1}</span>
              <div className="pair-fields">
                <input aria-label={`Sửa câu Anh ${index + 1}`} value={pair.english} onChange={(event) => editPair(pair.id, "english", event.target.value)} />
                <input aria-label={`Sửa câu Việt ${index + 1}`} value={pair.vietnamese} onChange={(event) => editPair(pair.id, "vietnamese", event.target.value)} />
              </div>
              <div className="pair-tools">
                {hasAudio && pair.clip && <button onClick={() => void playSource(pair.clip)} aria-label={`Nghe câu gốc ${index + 1} (xấp xỉ)`} title="Nghe câu gốc (xấp xỉ)">🎧</button>}
                <button onClick={() => playOne(lesson, index)} disabled={!pair.english.trim()} aria-label={`Luyện câu ${index + 1}`}>▶</button>
                <button onClick={() => movePair(index, -1)} disabled={index === 0} aria-label="Chuyển lên">↑</button>
                <button onClick={() => movePair(index, 1)} disabled={index === lesson.pairs.length - 1} aria-label="Chuyển xuống">↓</button>
                <button onClick={() => removePair(lesson.id, pair.id)} aria-label="Xóa câu">×</button>
              </div>
            </div>
          ))}
          <button className="btn" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: [...item.pairs, { id: crypto.randomUUID(), english: "", vietnamese: "", difficult: false }] }))}>+ Thêm câu</button>
        </div>
      )}
    </article>
  );
}

export default function LibraryPage() {
  const { store, playing, playDifficult, playOne, stopPlayback, patchLesson } = useLessons();
  const difficult = useMemo(
    () => store.lessons.flatMap((lesson) => lesson.pairs.filter((pair) => pair.difficult).map((pair) => ({ lesson, pair }))),
    [store.lessons],
  );

  return (
    <>
      <h1 className="page-title">Thư viện</h1>

      {store.lessons.length > 0 && <div className="section-head"><h2>Bài <span className="muted">{store.lessons.length}</span></h2></div>}

      {store.lessons.length === 0
        ? <div className="card empty">Chưa có bài nào. Bấm ＋ Thêm bài ở trên để tạo bài đầu tiên.</div>
        : store.lessons.map((lesson) => <LessonCard key={lesson.id} lesson={lesson} />)}

      {difficult.length > 0 && (
        <>
          <div className="section-head">
            <h2>Câu khó <span className="muted">{difficult.length}</span></h2>
            {playing?.kind === "difficult"
              ? <button type="button" className="btn" onClick={stopPlayback}>Dừng</button>
              : <button type="button" className="btn" onClick={playDifficult}>Phát câu khó</button>}
          </div>
          {difficult.map(({ lesson, pair }) => {
            const pairIndex = lesson.pairs.findIndex((value) => value.id === pair.id);
            return (
              <div className="hard-item" key={pair.id}>
                <button type="button" className="btn" aria-label={`Luyện câu: ${pair.english}`} onClick={() => playOne(lesson, pairIndex)}>▶</button>
                <div style={{ flex: 1 }}><strong>{pair.english}</strong><p>{pair.vietnamese.trim() || "Chưa có bản dịch"}</p><small>{lesson.title}</small></div>
                <button type="button" className="btn" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: item.pairs.map((value) => (value.id === pair.id ? withDifficult(value, false) : value)) }))}>Đã ổn</button>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

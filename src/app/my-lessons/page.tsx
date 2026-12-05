"use client";

import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { deleteAudio, getAudio } from "@/lib/audio-store";
import { prefetchSentences, readCloudConfig } from "@/lib/speech";
import { playSourceAudio, stopSourceAudio } from "@/lib/source-audio";
import { buildBackup, importBackup as readBackup } from "@/lib/backup";
import { Lesson } from "@/lib/lessons";
import { withDifficult } from "@/lib/review";
import { useLessons } from "../providers";
import { FeedSection } from "./feed-section";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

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

  function toggleDifficult(pairId: string) {
    patchLesson(lesson.id, (item) => ({ ...item, pairs: item.pairs.map((pair) => (pair.id === pairId ? withDifficult(pair, !pair.difficult) : pair)) }));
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
                <button onClick={() => playOne(lesson, index)} disabled={!pair.english.trim() || !pair.vietnamese.trim()} aria-label={`Luyện câu ${index + 1}`}>▶</button>
                <button onClick={() => movePair(index, -1)} disabled={index === 0} aria-label="Chuyển lên">↑</button>
                <button onClick={() => movePair(index, 1)} disabled={index === lesson.pairs.length - 1} aria-label="Chuyển xuống">↓</button>
                <button className={pair.difficult ? "on" : ""} aria-pressed={pair.difficult} onClick={() => toggleDifficult(pair.id)} aria-label={pair.difficult ? "Bỏ đánh dấu câu khó" : "Đánh dấu câu khó"}>{pair.difficult ? "★" : "☆"}</button>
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
  const { store, setStore, setNotice, playing, playDifficult, stopPlayback, patchLesson, voices, setVoice } = useLessons();
  const importRef = useRef<HTMLInputElement>(null);
  const [withRecordings, setWithRecordings] = useState(false);
  const [withVoice, setWithVoice] = useState(false);
  const [exporting, setExporting] = useState(false);
  const difficult = useMemo(
    () => store.lessons.flatMap((lesson) => lesson.pairs.filter((pair) => pair.difficult).map((pair) => ({ lesson, pair }))),
    [store.lessons],
  );

  async function exportBackup() {
    setExporting(true);
    try {
      const { blob, filename } = await buildBackup(store, { recordings: withRecordings, voice: withVoice, voices });
      downloadBlob(blob, filename);
    } catch (error) {
      console.error("Could not build the backup", error);
      setNotice("Không tạo được file sao lưu.");
    } finally {
      setExporting(false);
    }
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const { store: merged, summary } = await readBackup(file, store);
      setStore(() => merged);
      // Take the other device's voice choice only where this device has none.
      for (const [lang, voiceId] of Object.entries(summary.voices)) if (!voices[lang]) setVoice(lang, voiceId);
      const audio = summary.recordings || summary.voice ? ` Kèm ${summary.recordings} bản ghi và ${summary.voice} câu giọng đám mây.` : "";
      const skipped = summary.skippedRecordings ? ` Bỏ ${summary.skippedRecordings} bản ghi vì bộ nhớ âm thanh đã đầy.` : "";
      setNotice(`Đã nhập ${summary.lessons} bài. Bài trùng tên hoặc ID được giữ riêng.${audio}${skipped}`);
    } catch (error) {
      console.error("Could not import lesson backup", error);
      setNotice("File sao lưu không hợp lệ. Không có bài nào được nhập.");
    } finally {
      event.target.value = "";
    }
  }

  return (
    <>
      <h1 className="page-title">Thư viện</h1>
      <FeedSection />

      <div className="section-head"><h2>Bài đã lưu <span className="muted">{store.lessons.length}</span></h2></div>
      <div className="card-actions" style={{ marginTop: 0, marginBottom: 14 }}>
        <button className="btn" onClick={() => importRef.current?.click()}>Nhập bản sao lưu</button>
        <button className="btn" disabled={!store.lessons.length || exporting} onClick={() => void exportBackup()}>Xuất bài và tiến độ</button>
        <input ref={importRef} data-testid="import-file" className="visually-hidden" type="file" accept="application/json,.json,application/zip,.zip" onChange={importBackup} />
      </div>

      <div className="backup-options">
        <label><input type="checkbox" checked={withRecordings} onChange={(event) => setWithRecordings(event.target.checked)} /> Kèm bản ghi âm của các bài</label>
        <label><input type="checkbox" checked={withVoice} onChange={(event) => setWithVoice(event.target.checked)} /> Kèm giọng đám mây đã lưu</label>
        <p className="hint">{withRecordings || withVoice ? "File sẽ là .zip và có thể rất nặng. Bản ghi có thể có bản quyền, chỉ dùng để sao lưu cho chính bạn." : "Chỉ xuất chữ và tiến độ (.json). Chọn ô trên để kèm âm thanh (.zip)."} Nhập được cả .json lẫn .zip.</p>
      </div>

      {store.lessons.length === 0
        ? <div className="card empty">Chưa có bài riêng. Vào tab Nhập để tạo bài đầu tiên.</div>
        : store.lessons.map((lesson) => <LessonCard key={lesson.id} lesson={lesson} />)}

      <div className="section-head">
        <h2>Câu khó <span className="muted">{difficult.length}</span></h2>
        {difficult.length > 0 && (playing?.kind === "difficult"
          ? <button className="btn" onClick={stopPlayback}>Dừng</button>
          : <button className="btn" onClick={playDifficult}>Phát câu khó</button>)}
      </div>
      {difficult.length === 0
        ? <p className="section-sub">Đánh dấu câu bằng ☆ để gom chúng vào đây.</p>
        : difficult.map(({ lesson, pair }) => (
          <div className="hard-item" key={pair.id}>
            <span aria-hidden="true">★</span>
            <div style={{ flex: 1 }}><strong>{pair.english}</strong><p>{pair.vietnamese}</p><small>{lesson.title}</small></div>
            <button className="btn" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: item.pairs.map((value) => (value.id === pair.id ? withDifficult(value, false) : value)) }))}>Bỏ dấu</button>
          </div>
        ))}
    </>
  );
}

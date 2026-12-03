"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  emptyStore,
  isLessonStore,
  Lesson,
  LessonStore,
  mergeImport,
  parseLines,
  PlayStep,
  SentencePair,
  STORAGE_KEY,
  stepsForPair,
  uniqueTitle,
} from "@/lib/lessons";
import "./my-lessons.css";

type TranslatorInstance = {
  translate(text: string): Promise<string>;
  destroy?: () => void;
};

type TranslatorConstructor = {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<TranslatorInstance>;
};

declare global {
  interface Window {
    Translator?: TranslatorConstructor;
  }
}

type Removed = { lessonId: string; pair: SentencePair; index: number };
type Playing = { kind: "lesson" | "difficult" | "pair"; lessonId?: string; pairIndex: number } | null;

function downloadJson(data: LessonStore, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function speak(step: PlayStep): Promise<void> {
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(step.text);
    utterance.lang = step.lang;
    utterance.onend = () => resolve();
    utterance.onerror = () => reject(new Error("speech failed"));
    window.speechSynthesis.speak(utterance);
  });
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export default function MyLessonsPage() {
  const [store, setStore] = useState<LessonStore>(emptyStore);
  const [hydrated, setHydrated] = useState(false);
  const [title, setTitle] = useState("");
  const [input, setInput] = useState("");
  const [previewPairs, setPreviewPairs] = useState<SentencePair[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [translateProgress, setTranslateProgress] = useState("");
  const [playing, setPlaying] = useState<Playing>(null);
  const [pauseScale, setPauseScale] = useState(1);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const runId = useRef(0);
  const storeRef = useRef(store);
  const scaleRef = useRef(pauseScale);

  storeRef.current = store;
  scaleRef.current = pauseScale;

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("Service worker registration failed", error);
      });
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from localStorage
        if (isLessonStore(parsed)) setStore(parsed);
        else setNotice("Dữ liệu đã lưu không đúng dạng. Hãy nhập file sao lưu.");
      }
    } catch (error) {
      console.error("Could not read saved lessons", error);
      setNotice("Không đọc được bài đã lưu trên thiết bị này.");
    }
    setHydrated(true);
    return () => {
      runId.current += 1;
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (error) {
      console.error("Could not save lessons", error);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- surface a storage failure to the learner
      setNotice("Không lưu được. Thiết bị có thể đã hết chỗ.");
    }
  }, [store, hydrated]);

  const difficultCount = useMemo(
    () => store.lessons.reduce((total, lesson) => total + lesson.pairs.filter((pair) => pair.difficult).length, 0),
    [store.lessons],
  );
  const speechSupported = typeof window === "undefined" || "speechSynthesis" in window;

  function patchLesson(lessonId: string, patch: (lesson: Lesson) => Lesson) {
    setStore((current) => ({
      ...current,
      lessons: current.lessons.map((lesson) => (lesson.id === lessonId ? patch(lesson) : lesson)),
    }));
  }

  /* ---------- draft ---------- */

  function preparePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    const result = parseLines(input);
    setPreviewPairs(result.pairs);
    setErrors(result.errors);
    if (!result.pairs.length && !result.errors.length) setErrors(["Dán ít nhất một câu tiếng Anh."]);
  }

  function updatePair(index: number, patch: Partial<SentencePair>) {
    setPreviewPairs((pairs) => pairs.map((pair, pairIndex) => (pairIndex === index ? { ...pair, ...patch } : pair)));
  }

  async function translateMissing() {
    if (!window.isSecureContext) {
      setNotice("Dịch trong trình duyệt cần HTTPS hoặc localhost. Các câu có thể sửa tay.");
      return;
    }
    if (!window.Translator) {
      setNotice("Trình duyệt này chưa có Translator API. Hãy nhập câu Việt hoặc sửa tay.");
      return;
    }

    setBusy(true);
    setNotice("");
    let translator: TranslatorInstance | undefined;
    try {
      const options = { sourceLanguage: "en", targetLanguage: "vi" };
      const availability = await window.Translator.availability(options);
      if (availability === "unavailable") {
        setNotice("Bản dịch tiếng Anh–Việt chưa có trong trình duyệt này.");
        return;
      }

      translator = await window.Translator.create({
        ...options,
        monitor: (monitor) => {
          monitor.addEventListener("downloadprogress", (event) => {
            const progress = event as Event & { loaded?: number; total?: number };
            if (progress.total) {
              setTranslateProgress(`Đang tải gói dịch ${Math.round(((progress.loaded ?? 0) / progress.total) * 100)}%`);
            }
          });
        },
      });

      const missing = previewPairs
        .map((pair, index) => ({ pair, index }))
        .filter(({ pair }) => !pair.vietnamese.trim());

      for (let position = 0; position < missing.length; position += 1) {
        const { pair, index } = missing[position];
        setTranslateProgress(`Đang dịch ${position + 1}/${missing.length}`);
        const vietnamese = await translator.translate(pair.english);
        updatePair(index, { vietnamese });
      }
      setNotice("Đã dịch xong. Hãy xem lại câu rồi lưu bài.");
    } catch (error) {
      console.error("Browser translation failed", error);
      setNotice("Dịch bị lỗi. Hãy nhập hoặc sửa bản dịch bằng tay.");
    } finally {
      translator?.destroy?.();
      setTranslateProgress("");
      setBusy(false);
    }
  }

  const draftBlocker = errors.length > 0
    ? "Sửa các dòng lỗi trước khi lưu."
    : !title.trim()
      ? "Nhập tên bài."
      : previewPairs.some((pair) => !pair.english.trim() || !pair.vietnamese.trim())
        ? "Mỗi câu cần đủ tiếng Anh và tiếng Việt."
        : "";

  function saveLesson() {
    if (draftBlocker || !previewPairs.length) {
      setNotice(draftBlocker || "Dán ít nhất một câu tiếng Anh.");
      return;
    }
    const lessonTitle = uniqueTitle(title, store.lessons.map((lesson) => lesson.title));
    setStore((current) => ({
      ...current,
      lessons: [
        ...current.lessons,
        {
          id: crypto.randomUUID(),
          title: lessonTitle,
          createdAt: new Date().toISOString(),
          pairs: previewPairs.map((pair) => ({
            ...pair,
            english: pair.english.trim(),
            vietnamese: pair.vietnamese.trim(),
          })),
          currentIndex: 0,
          completed: false,
        },
      ],
    }));
    setTitle("");
    setInput("");
    setPreviewPairs([]);
    setErrors([]);
    setNotice(`Đã lưu bài “${lessonTitle}” trên thiết bị này.`);
  }

  /* ---------- saved lessons ---------- */

  function removePair(lessonId: string, pairId: string) {
    const lesson = store.lessons.find((item) => item.id === lessonId);
    const index = lesson?.pairs.findIndex((pair) => pair.id === pairId) ?? -1;
    if (!lesson || index < 0) return;
    setRemoved({ lessonId, pair: lesson.pairs[index], index });
    patchLesson(lessonId, (item) => {
      const pairs = item.pairs.filter((pair) => pair.id !== pairId);
      return { ...item, pairs, currentIndex: Math.min(item.currentIndex, Math.max(0, pairs.length - 1)) };
    });
  }

  function undoRemove() {
    if (!removed) return;
    const { lessonId, pair, index } = removed;
    patchLesson(lessonId, (lesson) => {
      const pairs = [...lesson.pairs];
      pairs.splice(Math.min(index, pairs.length), 0, pair);
      return { ...lesson, pairs };
    });
    setRemoved(null);
  }

  function deleteLesson(lesson: Lesson) {
    if (!window.confirm(`Xóa cả bài “${lesson.title}”? Không thể hoàn tác.`)) return;
    stopPlayback();
    setStore((current) => ({ ...current, lessons: current.lessons.filter((item) => item.id !== lesson.id) }));
    setRemoved((value) => (value?.lessonId === lesson.id ? null : value));
  }

  function addPair(lessonId: string) {
    patchLesson(lessonId, (lesson) => ({
      ...lesson,
      pairs: [...lesson.pairs, { id: crypto.randomUUID(), english: "", vietnamese: "", difficult: false }],
    }));
  }

  function renameLesson(lessonId: string, value: string) {
    patchLesson(lessonId, (lesson) => ({ ...lesson, title: value }));
  }

  function movePair(lessonId: string, index: number, direction: -1 | 1) {
    patchLesson(lessonId, (lesson) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= lesson.pairs.length) return lesson;
      const pairs = [...lesson.pairs];
      [pairs[index], pairs[nextIndex]] = [pairs[nextIndex], pairs[index]];
      return { ...lesson, pairs };
    });
  }

  function editPair(lessonId: string, pairId: string, field: "english" | "vietnamese", value: string) {
    patchLesson(lessonId, (lesson) => ({
      ...lesson,
      pairs: lesson.pairs.map((pair) => (pair.id === pairId ? { ...pair, [field]: value } : pair)),
    }));
  }

  function toggleDifficult(lessonId: string, pairId: string) {
    patchLesson(lessonId, (lesson) => ({
      ...lesson,
      pairs: lesson.pairs.map((pair) => (pair.id === pairId ? { ...pair, difficult: !pair.difficult } : pair)),
    }));
  }

  /* ---------- playback ---------- */

  function stopPlayback() {
    runId.current += 1;
    window.speechSynthesis?.cancel();
    setPlaying(null);
  }

  async function playPairs(
    kind: "lesson" | "difficult" | "pair",
    lessonId: string | undefined,
    items: { pair: SentencePair; index: number; lessonId: string }[],
  ) {
    if (!speechSupported) {
      setNotice("Trình duyệt này không hỗ trợ đọc giọng nói.");
      return;
    }
    runId.current += 1;
    const myRun = runId.current;
    window.speechSynthesis.cancel();
    try {
      for (const item of items) {
        if (runId.current !== myRun) return;
        setPlaying({ kind, lessonId: item.lessonId, pairIndex: item.index });
        if (kind === "lesson") patchLesson(item.lessonId, (lesson) => ({ ...lesson, currentIndex: item.index, completed: false }));
        const steps = stepsForPair(item.pair, item.index, scaleRef.current);
        for (const step of steps) {
          await speak(step);
          if (runId.current !== myRun) return;
          await sleep(step.pauseAfterMs);
          if (runId.current !== myRun) return;
        }
      }
      if (kind === "lesson" && lessonId) {
        patchLesson(lessonId, (lesson) => ({ ...lesson, currentIndex: 0, completed: true }));
        setNotice("Hoàn thành bài học.");
      }
      setPlaying(null);
    } catch (error) {
      if (runId.current === myRun) {
        console.error("Playback failed", error);
        setNotice("Không đọc được giọng nói trên trình duyệt này.");
        setPlaying(null);
      }
    }
  }

  function playLesson(lesson: Lesson) {
    const ready = lesson.pairs.map((pair, index) => ({ pair, index, lessonId: lesson.id }));
    if (!ready.length || ready.some(({ pair }) => !pair.english.trim() || !pair.vietnamese.trim())) {
      setNotice("Bài này còn câu thiếu tiếng Anh hoặc tiếng Việt.");
      return;
    }
    const start = lesson.completed ? 0 : Math.min(lesson.currentIndex, ready.length - 1);
    void playPairs("lesson", lesson.id, ready.slice(start));
  }

  function pauseLesson() {
    stopPlayback();
  }

  function playOne(lesson: Lesson, index: number) {
    void playPairs("pair", lesson.id, [{ pair: lesson.pairs[index], index, lessonId: lesson.id }]);
  }

  function playDifficult() {
    const items = store.lessons.flatMap((lesson) =>
      lesson.pairs
        .map((pair, index) => ({ pair, index, lessonId: lesson.id }))
        .filter(({ pair }) => pair.difficult),
    );
    void playPairs("difficult", undefined, items);
  }

  /* ---------- backup ---------- */

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isLessonStore(parsed)) {
        setNotice("File sao lưu không hợp lệ. Không có bài nào được nhập.");
        return;
      }
      setStore((current) => mergeImport(current, parsed));
      setNotice(`Đã nhập ${parsed.lessons.length} bài. Bài trùng tên hoặc ID được giữ riêng.`);
    } catch (error) {
      console.error("Could not import lesson backup", error);
      setNotice("File sao lưu không hợp lệ. Không có bài nào được nhập.");
    } finally {
      event.target.value = "";
    }
  }

  const secureHint = hydrated && typeof window !== "undefined" && !window.isSecureContext;

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">P</span><span>pimsleur</span>
        </Link>
        <nav className="top-nav">
          <Link href="/">Bài học</Link>
          <a className="active" href="/my-lessons">Bài của tôi</a>
        </nav>
        <span className="local-badge">LƯU TRÊN THIẾT BỊ</span>
      </header>

      <div className="page-wrap">
        <div className="page-heading">
          <div>
            <p className="eyebrow">GÓC HỌC CỦA BẠN</p>
            <h1>Bài học riêng</h1>
            <p className="lead">Dán câu của bạn. Nghe, nhớ và luyện theo cách riêng.</p>
          </div>
          <div className="heading-stats"><strong>{store.lessons.length}</strong><span>bài đã lưu</span><i /> <strong>{difficultCount}</strong><span>câu khó</span></div>
        </div>

        <p className="limits-note" data-testid="limits-note">
          Giọng đọc và dịch trong trình duyệt phụ thuộc thiết bị: cần trình duyệt có đọc giọng nói; Translator API chỉ có trên một số trình duyệt và cần HTTPS hoặc localhost.
          {!speechSupported && " Trình duyệt này không hỗ trợ đọc giọng nói."}
          {secureHint && " Trang này không ở trong secure context nên không dịch được."}
        </p>

        <section className="create-card">
          <div className="section-title"><span className="step-dot">1</span><div><h2>Tạo bài mới</h2><p>Mỗi dòng là một câu tiếng Anh.</p></div></div>
          <form onSubmit={preparePreview}>
            <label className="field-label" htmlFor="lesson-title">Tên bài</label>
            <input id="lesson-title" className="title-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ví dụ: Gọi món ở nhà hàng" maxLength={100} />
            <label className="field-label" htmlFor="lesson-lines">Câu cần học</label>
            <textarea id="lesson-lines" className="lesson-textarea" value={input} onChange={(event) => setInput(event.target.value)} placeholder={"I would like a cup of coffee.\nCould I see the menu?\n\nHoặc dán cả hai vế:\nI would like a cup of coffee. | Tôi muốn một tách cà phê."} rows={7} />
            <div className="format-hint"><span className="hint-mark">i</span><span>Không có <code>|</code>: app sẽ dịch. Có <code>|</code>: dùng câu Anh và Việt bạn đã nhập.</span></div>
            <button className="primary-button" type="submit">Xem và kiểm tra câu <span>→</span></button>
          </form>

          {(errors.length > 0 || previewPairs.length > 0) && (
            <div className="preview-area">
              <div className="preview-heading">
                <div><span className="step-dot">2</span><div><h3>Kiểm tra bản dịch</h3><p>{previewPairs.length} câu hợp lệ · sửa bản dịch trước khi lưu</p></div></div>
                {previewPairs.some((pair) => !pair.vietnamese.trim()) && <button className="secondary-button" disabled={busy} onClick={translateMissing}>{busy ? "Đang dịch…" : "Dịch câu còn thiếu"}</button>}
              </div>
              {translateProgress && <p className="progress-note" role="status">{translateProgress}</p>}
              {errors.length > 0 && <div className="error-box" role="alert">{errors.map((error) => <p key={error}>{error}</p>)}</div>}
              <div className="preview-list">
                {previewPairs.map((pair, index) => (
                  <article className="preview-pair" key={pair.id}>
                    <span className="pair-index">{String(index + 1).padStart(2, "0")}</span>
                    <div className="pair-fields">
                      <input aria-label={`Câu tiếng Anh ${index + 1}`} value={pair.english} onChange={(event) => updatePair(index, { english: event.target.value })} />
                      <input aria-label={`Nghĩa tiếng Việt ${index + 1}`} value={pair.vietnamese} onChange={(event) => updatePair(index, { vietnamese: event.target.value })} placeholder="Bản dịch tiếng Việt" />
                    </div>
                  </article>
                ))}
              </div>
              {draftBlocker && <p className="progress-note">{draftBlocker}</p>}
              {previewPairs.length > 0 && <button className="primary-button save-button" disabled={Boolean(draftBlocker)} onClick={saveLesson}>Lưu bài học <span>→</span></button>}
            </div>
          )}
        </section>

        <section className="saved-section">
          <div className="saved-heading">
            <div><p className="eyebrow">THƯ VIỆN CỦA BẠN</p><h2>Bài đã lưu <span>{store.lessons.length}</span></h2></div>
            <div className="backup-actions">
              <label className="pause-setting">Hệ số nghỉ
                <input aria-label="Hệ số nghỉ" type="number" min={0.1} max={3} step={0.1} value={pauseScale} onChange={(event) => setPauseScale(Math.min(3, Math.max(0.1, Number(event.target.value) || 1)))} />
              </label>
              <button className="secondary-button" onClick={() => importRef.current?.click()}>Nhập bản sao lưu</button>
              <button className="secondary-button" disabled={!store.lessons.length} onClick={() => downloadJson(store, `pimsleur-backup-${new Date().toISOString().slice(0, 10)}.json`)}>Xuất bài và tiến độ</button>
              <input ref={importRef} data-testid="import-file" className="visually-hidden" type="file" accept="application/json,.json" onChange={importBackup} />
            </div>
          </div>

          {store.lessons.length === 0 ? (
            <div className="empty-state"><span className="empty-icon">♫</span><h3>Chưa có bài riêng</h3><p>Dán vài câu ở trên để tạo bài đầu tiên của bạn.</p></div>
          ) : (
            <div className="saved-list">
              {store.lessons.map((lesson, lessonIndex) => {
                const active = playing?.kind === "lesson" && playing.lessonId === lesson.id;
                return (
                  <article className="saved-card" key={lesson.id} data-testid={`lesson-${lesson.title}`}>
                    <div className="saved-card-top">
                      <div className="saved-title"><span className="saved-number">{String(lessonIndex + 1).padStart(2, "0")}</span><div><input className="saved-title-input" aria-label="Tên bài" value={lesson.title} onChange={(event) => renameLesson(lesson.id, event.target.value)} /><p>{lesson.pairs.length} câu · {lesson.completed ? "đã hoàn thành" : `đang ở câu ${lesson.currentIndex + 1}`}</p></div></div>
                      <div className="card-actions">
                        {active
                          ? <button className="study-button" onClick={pauseLesson}>Tạm dừng <span>❚❚</span></button>
                          : <button className="study-button" onClick={() => playLesson(lesson)} disabled={!lesson.pairs.length}>{lesson.completed ? "Học lại" : lesson.currentIndex > 0 ? "Tiếp tục" : "Phát cả bài"} <span>▶</span></button>}
                        <button className="secondary-button" onClick={() => deleteLesson(lesson)}>Xóa bài</button>
                      </div>
                    </div>
                    {active && <p className="progress-note" role="status">Đang phát câu {playing.pairIndex + 1}/{lesson.pairs.length}</p>}
                    {lesson.pairs.length === 0 ? <p className="empty-lesson">Bài chưa có câu. Thêm câu bên dưới.</p> : null}
                    <div className="saved-pairs">
                      {lesson.pairs.map((pair, index) => (
                        <div className="saved-pair" key={pair.id}>
                          <span className="pair-index">{String(index + 1).padStart(2, "0")}</span>
                          <div className="pair-fields">
                            <input aria-label={`Sửa câu Anh ${index + 1}`} value={pair.english} onChange={(event) => editPair(lesson.id, pair.id, "english", event.target.value)} />
                            <input aria-label={`Sửa câu Việt ${index + 1}`} value={pair.vietnamese} onChange={(event) => editPair(lesson.id, pair.id, "vietnamese", event.target.value)} />
                          </div>
                          <div className="pair-tools">
                            <button onClick={() => playOne(lesson, index)} disabled={!pair.english.trim() || !pair.vietnamese.trim()} aria-label={`Luyện câu ${index + 1}`}>▶</button>
                            <button onClick={() => movePair(lesson.id, index, -1)} disabled={index === 0} aria-label="Chuyển lên">↑</button>
                            <button onClick={() => movePair(lesson.id, index, 1)} disabled={index === lesson.pairs.length - 1} aria-label="Chuyển xuống">↓</button>
                            <button className={pair.difficult ? "hard-active" : ""} onClick={() => toggleDifficult(lesson.id, pair.id)} aria-pressed={pair.difficult} aria-label={pair.difficult ? "Bỏ đánh dấu câu khó" : "Đánh dấu câu khó"}>{pair.difficult ? "★" : "☆"}</button>
                            <button className="delete-pair" onClick={() => removePair(lesson.id, pair.id)} aria-label="Xóa câu">×</button>
                          </div>
                        </div>
                      ))}
                      <button className="add-pair-button" onClick={() => addPair(lesson.id)}>+ Thêm câu</button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="hard-section">
          <div className="saved-heading">
            <div><p className="eyebrow">ÔN LẠI</p><h2>Câu khó <span>{difficultCount}</span></h2></div>
            {difficultCount > 0 && (playing?.kind === "difficult"
              ? <button className="secondary-button" onClick={stopPlayback}>Dừng</button>
              : <button className="secondary-button" onClick={playDifficult}>Phát câu khó</button>)}
          </div>
          {difficultCount === 0 ? <p className="hard-empty">Đánh dấu câu bằng ☆ để gom chúng vào đây.</p> : (
            <div className="hard-list">
              {store.lessons.flatMap((lesson) => lesson.pairs.filter((pair) => pair.difficult).map((pair) => (
                <div className="hard-pair" key={pair.id}><span>★</span><div><strong>{pair.english}</strong><p>{pair.vietnamese}</p><small>{lesson.title}</small></div><button onClick={() => toggleDifficult(lesson.id, pair.id)}>Bỏ dấu</button></div>
              )))}
            </div>
          )}
        </section>

        <footer className="privacy-note"><span>⌑</span><p>Bài và tiến độ chỉ lưu trong trình duyệt này. Hãy xuất file sao lưu nếu đổi máy hoặc xóa dữ liệu trình duyệt.</p></footer>
        {removed && <div className="notice undo-notice" role="status">Đã xóa một câu. <button onClick={undoRemove}>Hoàn tác</button></div>}
        {notice && <div className="notice" role="status">{notice}</div>}
      </div>
    </main>
  );
}

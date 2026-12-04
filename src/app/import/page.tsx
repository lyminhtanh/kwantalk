"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { parseLines, SentencePair, uniqueTitle } from "@/lib/lessons";
import { useLessons } from "../providers";

type TranslatorInstance = { translate(text: string): Promise<string>; destroy?: () => void };
type TranslatorConstructor = {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: { sourceLanguage: string; targetLanguage: string; monitor?: (monitor: EventTarget) => void }): Promise<TranslatorInstance>;
};
declare global {
  interface Window {
    Translator?: TranslatorConstructor;
  }
}

export default function ImportPage() {
  const { store, setStore, setNotice } = useLessons();
  const [title, setTitle] = useState("");
  const [input, setInput] = useState("");
  const [previewPairs, setPreviewPairs] = useState<SentencePair[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  function preparePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    const result = parseLines(input);
    setPreviewPairs(result.pairs);
    setErrors(result.errors);
    if (!result.pairs.length && !result.errors.length) setErrors(["Dán ít nhất một câu tiếng Anh."]);
  }

  function updatePair(index: number, patch: Partial<SentencePair>) {
    setPreviewPairs((pairs) => pairs.map((pair, position) => (position === index ? { ...pair, ...patch } : pair)));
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
      if ((await window.Translator.availability(options)) === "unavailable") {
        setNotice("Bản dịch tiếng Anh–Việt chưa có trong trình duyệt này.");
        return;
      }
      translator = await window.Translator.create({
        ...options,
        monitor: (monitor) => {
          monitor.addEventListener("downloadprogress", (event) => {
            const info = event as Event & { loaded?: number; total?: number };
            if (info.total) setProgress(`Đang tải gói dịch ${Math.round(((info.loaded ?? 0) / info.total) * 100)}%`);
          });
        },
      });
      const missing = previewPairs.map((pair, index) => ({ pair, index })).filter(({ pair }) => !pair.vietnamese.trim());
      for (let position = 0; position < missing.length; position += 1) {
        const { pair, index } = missing[position];
        setProgress(`Đang dịch ${position + 1}/${missing.length}`);
        updatePair(index, { vietnamese: await translator.translate(pair.english) });
      }
      setNotice("Đã dịch xong. Hãy xem lại câu rồi lưu bài.");
    } catch (error) {
      console.error("Browser translation failed", error);
      setNotice("Dịch bị lỗi. Hãy nhập hoặc sửa bản dịch bằng tay.");
    } finally {
      translator?.destroy?.();
      setProgress("");
      setBusy(false);
    }
  }

  const blocker = errors.length > 0
    ? "Sửa các dòng lỗi trước khi lưu."
    : !title.trim()
      ? "Nhập tên bài."
      : previewPairs.some((pair) => !pair.english.trim() || !pair.vietnamese.trim())
        ? "Mỗi câu cần đủ tiếng Anh và tiếng Việt."
        : "";

  function saveLesson() {
    if (blocker || !previewPairs.length) {
      setNotice(blocker || "Dán ít nhất một câu tiếng Anh.");
      return;
    }
    const lessonTitle = uniqueTitle(title, store.lessons.map((lesson) => lesson.title));
    setStore((current) => ({
      ...current,
      lessons: [...current.lessons, {
        id: crypto.randomUUID(),
        title: lessonTitle,
        createdAt: new Date().toISOString(),
        pairs: previewPairs.map((pair) => ({ ...pair, english: pair.english.trim(), vietnamese: pair.vietnamese.trim() })),
        currentIndex: 0,
        completed: false,
      }],
    }));
    setTitle("");
    setInput("");
    setPreviewPairs([]);
    setErrors([]);
    setNotice(`Đã lưu bài “${lessonTitle}” trên thiết bị này.`);
  }

  return (
    <>
      <h1 className="page-title">Nhập bài</h1>
      <p className="page-sub">Mỗi dòng là một câu tiếng Anh.</p>

      <form onSubmit={preparePreview}>
        <label className="field-label" htmlFor="lesson-title">Tên bài</label>
        <input id="lesson-title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ví dụ: Gọi món ở nhà hàng" maxLength={100} />
        <label className="field-label" htmlFor="lesson-lines">Câu cần học</label>
        <textarea id="lesson-lines" className="textarea" value={input} onChange={(event) => setInput(event.target.value)} placeholder={"I would like a cup of coffee.\nCould I see the menu?\n\nHoặc dán cả hai vế:\nI would like a cup of coffee. | Tôi muốn một tách cà phê."} />
        <p className="hint">Không có <code>|</code>: app sẽ dịch trong trình duyệt. Có <code>|</code>: dùng câu Anh và Việt bạn đã nhập.</p>
        <button className="btn primary" type="submit">Xem và kiểm tra câu</button>
      </form>

      {(errors.length > 0 || previewPairs.length > 0) && (
        <section aria-label="Kiểm tra bản dịch">
          <div className="section-head">
            <h2>Kiểm tra bản dịch</h2>
            {previewPairs.some((pair) => !pair.vietnamese.trim()) && <button className="btn" disabled={busy} onClick={translateMissing}>{busy ? "Đang dịch…" : "Dịch câu còn thiếu"}</button>}
          </div>
          <p className="section-sub">{previewPairs.length} câu hợp lệ · sửa bản dịch trước khi lưu</p>
          {progress && <p className="progress-note" role="status">{progress}</p>}
          {errors.length > 0 && <div className="error-box">{errors.map((error) => <p key={error}>{error}</p>)}</div>}
          {previewPairs.map((pair, index) => (
            <div className="pair-row" key={pair.id}>
              <span className="pair-index">{index + 1}</span>
              <div className="pair-fields">
                <input aria-label={`Câu tiếng Anh ${index + 1}`} value={pair.english} onChange={(event) => updatePair(index, { english: event.target.value })} />
                <input aria-label={`Nghĩa tiếng Việt ${index + 1}`} value={pair.vietnamese} onChange={(event) => updatePair(index, { vietnamese: event.target.value })} placeholder="Bản dịch tiếng Việt" />
              </div>
              <span />
            </div>
          ))}
          {blocker && <p className="progress-note">{blocker}</p>}
          {previewPairs.length > 0 && <button className="btn primary" disabled={Boolean(blocker)} onClick={saveLesson}>Lưu bài học</button>}
          {" "}<Link className="btn" style={{ display: "inline-grid", alignItems: "center" }} href="/my-lessons">Mở thư viện</Link>
        </section>
      )}
    </>
  );
}

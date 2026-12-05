"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { hasAudioStorage, MAX_TOTAL_BYTES, requestPersistence, saveAudio, totalAudioBytes } from "@/lib/audio-store";
import { aiAvailable, REVIEW_MESSAGES, reviewLines, Suggestion } from "@/lib/ai-review";
import { cleanPaste } from "@/lib/clean";
import { findNonEnglish } from "@/lib/language";
import { parseLines, SentencePair, uniqueTitle } from "@/lib/lessons";
import { TimedSentence } from "@/lib/sentences";
import { ENGINES, readCloudConfig } from "@/lib/speech";
import { RecordingPanel, RecordingResult } from "./recording-panel";
import { FeedSection } from "../my-lessons/feed-section";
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
  const { store, setStore, setNotice, speakText, pauseScale } = useLessons();
  const [title, setTitle] = useState("");
  const [input, setInput] = useState("");
  const [previewPairs, setPreviewPairs] = useState<SentencePair[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [nonEnglish, setNonEnglish] = useState<number[]>([]);
  const [cleanNote, setCleanNote] = useState("");
  const [aiOn, setAiOn] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion>>({});
  const [reviewing, setReviewing] = useState(false);
  const [reviewNote, setReviewNote] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the cloud voice setting is only known on the client
    setAiOn(aiAvailable(readCloudConfig()));
  }, []);
  const [recording, setRecording] = useState<{ blob: Blob; durationMs: number; sentences: TimedSentence[] } | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const previewRun = useRef(0);

  function stopDraft() {
    previewRun.current += 1;
    ENGINES.forEach((engine) => engine.cancel());
    setPreviewPlaying(false);
  }

  async function playDraft(list: SentencePair[]) {
    const mine = ++previewRun.current;
    setPreviewPlaying(true);
    try {
      for (const pair of list) {
        if (previewRun.current !== mine) return;
        await speakText(pair.english, "en-US");
        if (previewRun.current !== mine) return;
        await new Promise((resolve) => setTimeout(resolve, Math.round(600 * pauseScale)));
      }
    } catch (error) {
      console.error("Could not play the draft preview", error);
    } finally {
      if (previewRun.current === mine) setPreviewPlaying(false);
    }
  }

  function acceptRecording(result: RecordingResult) {
    stopDraft();
    setRecording({ blob: result.blob, durationMs: result.durationMs, sentences: result.sentences });
    setTitle((current) => current || result.title);
    setInput(result.sentences.map((sentence) => sentence.text).join("\n"));
    setPreviewPairs([]);
    setErrors([]);
    setNotice("Đã nhận dạng xong. Bấm “Nghe thử” để sửa lại trước khi lưu.");
  }

  function preparePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    // Rule-based cleanup first: it drops headings and splits "English. Vietnamese." lines, with no model involved.
    const cleaned = cleanPaste(input);
    if (cleaned.text !== input) setInput(cleaned.text);
    const parts = [
      cleaned.summary.split ? `tách ${cleaned.summary.split} dòng thành câu Anh và nghĩa Việt` : "",
      cleaned.summary.dropped.length ? `bỏ ${cleaned.summary.dropped.length} dòng tiêu đề (${cleaned.summary.dropped.map((line) => `“${line}”`).join(", ")})` : "",
      cleaned.summary.vietnameseOnly ? `${cleaned.summary.vietnameseOnly} dòng chỉ có tiếng Việt, hãy kiểm tra` : "",
    ].filter(Boolean);
    setCleanNote(parts.length ? `Đã tự ${parts.join("; ")}.` : "");
    setSuggestions({});
    setReviewNote("");
    const result = parseLines(cleaned.text);
    let pairs = result.pairs;
    if (recording && !result.errors.length) {
      if (pairs.length === recording.sentences.length) {
        pairs = pairs.map((pair, index) => ({ ...pair, clip: { startMs: recording.sentences[index].startMs, endMs: recording.sentences[index].endMs } }));
      } else {
        setNotice("Số câu đã đổi, nên nút “Nghe câu gốc” bị bỏ. Bạn vẫn nghe được cả bản ghi.");
      }
    }
    setPreviewPairs(pairs);
    setTitle((current) => current.trim() || pairs[0]?.english.trim().slice(0, 48) || current);
    setErrors(result.errors);
    setNonEnglish([]);
    if (!result.pairs.length && !result.errors.length) setErrors(["Dán ít nhất một câu tiếng Anh."]);
    if (!pairs.length) return pairs;
    void findNonEnglish(pairs.map((pair) => pair.english)).then(setNonEnglish);
    if (!result.errors.length && pairs.some((pair) => !pair.vietnamese.trim())) void translateMissing(pairs, true);
    return pairs;
  }

  function submitPreview(event: FormEvent<HTMLFormElement>) {
    const pairs = preparePreview(event);
    if (pairs.length) void playDraft(pairs);
  }

  async function askAi() {
    const config = readCloudConfig();
    if (!aiAvailable(config)) return setAiOn(false);
    setReviewing(true);
    setReviewNote("");
    const sent = previewPairs;
    const outcome = await reviewLines(config, sent.map((pair, index) => ({ id: index, en: pair.english, vi: pair.vietnamese })));
    const found: Record<string, Suggestion> = {};
    for (const suggestion of outcome.suggestions) found[sent[suggestion.id].id] = suggestion;
    setSuggestions(found);
    if (outcome.status !== "ok") setReviewNote(REVIEW_MESSAGES[outcome.status]);
    else if (!outcome.suggestions.length) setReviewNote(`AI đã kiểm tra ${outcome.checked} câu và không thấy gì cần sửa.`);
    else setReviewNote(`AI gợi ý sửa ${outcome.suggestions.length}/${outcome.checked} câu. Bạn quyết định từng câu.`);
    setReviewing(false);
  }

  function applySuggestions(ids: string[]) {
    setPreviewPairs((pairs) => pairs.flatMap((pair) => {
      const suggestion = suggestions[pair.id];
      if (!suggestion || !ids.includes(pair.id)) return [pair];
      if (!suggestion.en && !suggestion.vi) return []; // not a sentence: the suggestion is to drop it
      return [{ ...pair, english: suggestion.en || pair.english, vietnamese: suggestion.vi || pair.vietnamese }];
    }));
    setSuggestions((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
  }

  function keepAsIs(id: string) {
    setSuggestions((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
  }

  function updatePair(index: number, patch: Partial<SentencePair>) {
    setPreviewPairs((pairs) => pairs.map((pair, position) => (position === index ? { ...pair, ...patch } : pair)));
  }

  /** `auto` runs right after the preview. It only translates when the language pack is already on the device, and stays quiet otherwise. */
  async function translateMissing(source: SentencePair[] = previewPairs, auto = false) {
    if (auto && (!window.isSecureContext || !window.Translator)) return;
    if (!window.isSecureContext) {
      setNotice("Dịch trong trình duyệt cần HTTPS hoặc localhost. Các câu có thể sửa tay.");
      return;
    }
    if (!window.Translator) {
      setNotice("Trình duyệt này chưa có Translator API. Hãy nhập câu Việt hoặc sửa tay.");
      return;
    }
    setBusy(true);
    if (!auto) setNotice("");
    let translator: TranslatorInstance | undefined;
    try {
      const options = { sourceLanguage: "en", targetLanguage: "vi" };
      const availability = await window.Translator.availability(options);
      if (auto && availability !== "available") return;
      if (availability === "unavailable") {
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
      const missing = source.map((pair, index) => ({ pair, index })).filter(({ pair }) => !pair.vietnamese.trim());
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

  const blocker = errors.length > 0 ? "Sửa các dòng lỗi trước khi lưu." : "";

  async function keepRecording(lessonId: string, audio: { blob: Blob; durationMs: number }) {
    try {
      if (!hasAudioStorage()) throw new Error("no storage");
      if ((await totalAudioBytes()) + audio.blob.size > MAX_TOTAL_BYTES) {
        setNotice("Bộ nhớ âm thanh đã đầy (200 MB). Bài đã lưu nhưng không kèm bản ghi. Hãy xóa âm thanh của bài cũ.");
        return;
      }
      await saveAudio({ lessonId, blob: audio.blob, durationMs: audio.durationMs, createdAt: new Date().toISOString() });
      void requestPersistence();
    } catch (error) {
      console.error("Could not store the recording", error);
      setNotice("Bài đã lưu nhưng không lưu được bản ghi trên trình duyệt này.");
    }
  }

  function saveLesson() {
    stopDraft();
    if (blocker || !previewPairs.length) {
      setNotice(blocker || "Dán ít nhất một câu tiếng Anh.");
      return;
    }
    const lessonTitle = uniqueTitle(title.trim() || previewPairs[0]?.english.trim().slice(0, 48) || "Bài mới", store.lessons.map((lesson) => lesson.title));
    const lessonId = crypto.randomUUID();
    setStore((current) => ({
      ...current,
      lessons: [...current.lessons, {
        id: lessonId,
        title: lessonTitle,
        createdAt: new Date().toISOString(),
        pairs: previewPairs.map((pair) => ({ ...pair, english: pair.english.trim(), vietnamese: pair.vietnamese.trim() })),
        currentIndex: 0,
        completed: false,
      }],
    }));
    if (recording) void keepRecording(lessonId, recording);
    setTitle("");
    setRecording(null);
    setInput("");
    setPreviewPairs([]);
    setErrors([]);
    setNotice(`Đã lưu bài “${lessonTitle}” trên thiết bị này.`);
  }

  return (
    <>
      <h1 className="page-title">Thêm bài</h1>
      <p className="page-sub">Mỗi dòng là một câu tiếng Anh.</p>

      <form onSubmit={submitPreview}>
        <label className="field-label" htmlFor="lesson-lines">Câu cần học</label>
        <textarea id="lesson-lines" className="textarea" value={input} onChange={(event) => setInput(event.target.value)} placeholder={"I would like a cup of coffee.\nCould I see the menu?"} />
        <div className="card-actions">
          <button className="btn primary" type="submit" disabled={previewPlaying}>Nghe thử</button>
          {previewPlaying && <button type="button" className="btn" onClick={stopDraft}>Dừng nghe thử</button>}
        </div>
      </form>

      <details className="more-ways tips">
        <summary>Mẹo</summary>
        <p className="hint">Mỗi dòng là một câu tiếng Anh. Muốn kèm nghĩa Việt, viết <code>câu Anh | nghĩa Việt</code> trên cùng dòng. Thiếu nghĩa Việt vẫn lưu được; màn phát sẽ hiện “Chưa có bản dịch”. Câu không có <code>|</code> có thể được app tự dịch trong trình duyệt ở bước kiểm tra.</p>
      </details>

      <details className="more-ways">
        <summary>Cách khác</summary>
        <RecordingPanel onResult={acceptRecording} />
        <FeedSection />
      </details>

      {(errors.length > 0 || previewPairs.length > 0) && (
        <section aria-label="Kiểm tra bản dịch">
          <div className="section-head">
            <h2>Kiểm tra bản dịch</h2>
            {previewPairs.some((pair) => !pair.vietnamese.trim()) && <button className="btn" disabled={busy} onClick={() => void translateMissing()}>{busy ? "Đang dịch…" : "Dịch câu còn thiếu"}</button>}
            {aiOn && previewPairs.length > 0 && <button className="btn" disabled={reviewing || busy} onClick={() => void askAi()}>{reviewing ? "AI đang kiểm tra…" : "Nhờ AI kiểm tra"}</button>}
            {previewPairs.length > 0 && (previewPlaying
              ? <button type="button" className="btn" onClick={stopDraft}>Dừng nghe thử</button>
              : <button type="button" className="btn" onClick={() => void playDraft(previewPairs)}>Nghe thử lại</button>)}
          </div>
          <label className="field-label" htmlFor="lesson-title">Tên bài</label>
          <input id="lesson-title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ví dụ: Gọi món ở nhà hàng" maxLength={100} />
          {cleanNote && <p className="progress-note" role="status" data-testid="clean-note">{cleanNote}</p>}
          {reviewNote && <p className="progress-note" role="status" data-testid="review-note">{reviewNote}</p>}
          {Object.keys(suggestions).length > 1 && (
            <button className="btn primary" onClick={() => applySuggestions(Object.keys(suggestions))}>Dùng tất cả gợi ý ({Object.keys(suggestions).length})</button>
          )}
          <p className="section-sub">{previewPairs.length} câu hợp lệ · sửa bản dịch trước khi lưu</p>
          {progress && <p className="progress-note" role="status">{progress}</p>}
          {nonEnglish.length > 0 && (
            <p className="progress-note" role="status" data-testid="language-warning">
              Câu {nonEnglish.map((index) => index + 1).join(", ")} có vẻ không phải tiếng Anh. Hãy kiểm tra lại, hoặc bỏ qua nếu đúng ý bạn.
            </p>
          )}
          {errors.length > 0 && <div className="error-box">{errors.map((error) => <p key={error}>{error}</p>)}</div>}
          {previewPairs.map((pair, index) => (
            <div className="pair-row" key={pair.id}>
              <span className="pair-index">{index + 1}</span>
              <div className="pair-fields">
                <input aria-label={`Câu tiếng Anh ${index + 1}`} value={pair.english} onChange={(event) => updatePair(index, { english: event.target.value })} />
                <input aria-label={`Nghĩa tiếng Việt ${index + 1}`} value={pair.vietnamese} onChange={(event) => updatePair(index, { vietnamese: event.target.value })} placeholder="Bản dịch (tuỳ chọn)" />
              </div>
              <span />
              {suggestions[pair.id] && (
                <div className="suggestion" data-testid={`suggestion-${index + 1}`}>
                  <p><strong>AI gợi ý:</strong> {suggestions[pair.id].reason || "Nên sửa câu này."}</p>
                  {suggestions[pair.id].en || suggestions[pair.id].vi
                    ? (
                      <>
                        {suggestions[pair.id].en && suggestions[pair.id].en !== pair.english && <p>EN: {suggestions[pair.id].en}</p>}
                        {suggestions[pair.id].vi && suggestions[pair.id].vi !== pair.vietnamese && <p>VI: {suggestions[pair.id].vi}</p>}
                      </>
                    )
                    : <p>Dòng này không phải một câu học.</p>}
                  <div className="card-actions">
                    <button className="btn primary" onClick={() => applySuggestions([pair.id])}>{suggestions[pair.id].en || suggestions[pair.id].vi ? "Dùng gợi ý" : "Bỏ dòng này"}</button>
                    <button className="btn" onClick={() => keepAsIs(pair.id)}>Giữ nguyên</button>
                  </div>
                </div>
              )}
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

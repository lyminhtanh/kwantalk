"use client";

import { useState } from "react";
import Link from "next/link";
import type { ToolEvent, ToolState } from "./tool-flow.ts";
import type { Lesson } from "@/lib/lessons.ts";

export type ToolCardHost = {
  busy: boolean;
  onEvent: (event: ToolEvent) => void;
  lessons: Lesson[];
  onOpenLesson: (lessonId: string) => void;
};

const areaStyle = { width: "100%", minHeight: 120 } as const;

export function ToolCard({ state, host }: { state: ToolState; host: ToolCardHost }) {
  const { busy, onEvent, lessons, onOpenLesson } = host;
  const [title, setTitle] = useState(state.title);
  const [text, setText] = useState(state.draftText);
  const [seen, setSeen] = useState(`${state.mode}:${state.lessonId}:${state.step}`);
  const key = `${state.mode}:${state.lessonId}:${state.step === "collect" ? "collect" : ""}`;
  if (key !== seen) {
    setSeen(key);
    setTitle(state.title);
    setText(state.draftText);
  }
  if (state.step === "idle") return null;
  const isCreate = state.mode === "create";

  return (
    <article className="guide-card" data-testid="tool-card" data-step={state.step} data-mode={state.mode ?? ""}>
      <h4>{isCreate ? "Tạo bài mới từ văn bản" : "Tách / gộp câu trong bài"}</h4>
      {state.step === "collect" && isCreate && (
        <>
          <p>Mỗi dòng là một câu. Viết theo mẫu: Câu gốc | Bản dịch (dấu | là tuỳ chọn).</p>
          <label>
            Tên bài (tuỳ chọn)
            <input className="input" type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Để trống sẽ lấy từ câu đầu" />
          </label>
          <label>
            Các câu
            <textarea className="input" style={areaStyle} value={text} onChange={(e) => setText(e.target.value)} aria-label="Các câu của bài mới" />
          </label>
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SUBMIT_CREATE", title, text })}>Xem tóm tắt</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
      {state.step === "collect" && !isCreate && (
        <>
          <p>Chọn bài trong thư viện, rồi sửa các câu theo thứ tự mới. Mỗi dòng là một câu, mẫu: Câu gốc | Bản dịch.</p>
          <label>
            Chọn bài
            <select className="input" value={state.lessonId} aria-label="Chọn bài trong thư viện" onChange={(e) => { if (e.target.value) onEvent({ type: "SELECT_LESSON", lessonId: e.target.value }); }}>
              <option value="">— Chưa chọn bài —</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title} ({l.pairs.length} câu)</option>)}
            </select>
          </label>
          {state.lessonId && (
            <label>
              Các câu mới (đang là câu hiện tại của “{state.lessonTitle}”)
              <textarea className="input" style={areaStyle} value={text} onChange={(e) => setText(e.target.value)} aria-label="Các câu thay thế" />
            </label>
          )}
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy || !state.lessonId} onClick={() => onEvent({ type: "SUBMIT_RESEGMENT", text })}>Xem tóm tắt</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
      {state.step === "confirm" && (
        <>
          <p role="status">
            {isCreate
              ? `Sẽ tạo bài mới “${state.title.trim() || state.sentences[0]?.text?.slice(0, 48) || ""}” gồm ${state.sentences.length} câu. Chưa có gì được ghi cho tới khi bạn xác nhận.`
              : `Sẽ thay ${state.oldCount} câu cũ của “${state.lessonTitle}” bằng ${state.sentences.length} câu mới. Bản cũ được giữ làm backup một mức để hoàn tác.`}
          </p>
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "CONFIRM" })}>Xác nhận ghi</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "BACK_TO_COLLECT" })}>Quay lại sửa</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
      {state.step === "working" && <p role="status">Đang ghi…</p>}
      {state.step === "restoreConfirm" && (
        <>
          <p role="alert">Khôi phục các câu trước khi tách/gộp? Bài sẽ về đúng bản cũ.</p>
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "RESTORE_CONFIRM" })}>Khôi phục bản cũ</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "RESTORE_CANCEL" })}>Giữ bản mới</button>
          </div>
        </>
      )}
      {state.step === "done" && (
        <>
          <p role="status">
            {state.restored
              ? `Đã khôi phục “${state.lessonTitle || state.resultTitle}” về ${state.resultCount} câu cũ.`
              : isCreate
                ? `Đã tạo bài “${state.resultTitle}” gồm ${state.resultCount} câu.`
                : `Đã thay câu của “${state.lessonTitle}”: ${state.oldCount} câu cũ → ${state.resultCount} câu mới. Bản cũ đã được giữ làm backup.`}
          </p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => onOpenLesson(state.resultLessonId || state.lessonId)}>Mở bài</button>
            {!isCreate && !state.restored && (
              <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "REQUEST_RESTORE" })}>Hoàn tác</button>
            )}
            <Link className="btn" href="/my-lessons" onClick={() => onEvent({ type: "CANCEL" })}>Về thư viện</Link>
            <button type="button" className="btn" onClick={() => onEvent({ type: "CANCEL" })}>Xong</button>
          </div>
        </>
      )}
      {state.step === "failed" && (
        <>
          <p role="alert">Chưa ghi được: {state.error || "có lỗi xảy ra."}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "RETRY" })}>Thử lại</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
    </article>
  );
}

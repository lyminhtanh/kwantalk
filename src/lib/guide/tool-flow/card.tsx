"use client";

import { useState } from "react";
import Link from "next/link";
import type { ToolEvent, ToolState } from "./tool-flow.ts";
import type { Lesson } from "@/lib/lessons.ts";

export type ToolCardHost = {
  busy: boolean;
  onEvent: (event: ToolEvent) => void;
  /** Force-stop while a draft request is running (r2-C N1): the busy guard must not trap the learner. */
  onForceCancel?: () => void;
  lessons: Lesson[];
  onOpenLesson: (lessonId: string) => void;
};

const areaStyle = { width: "100%", minHeight: 120 } as const;



export function ToolCard({ state, host }: { state: ToolState; host: ToolCardHost }) {
  const { busy, onEvent, lessons, onOpenLesson } = host;
  const [title, setTitle] = useState(state.title);
  const [text, setText] = useState(state.draftText);
  const [picked, setPicked] = useState<number[]>([]);
  const [rowEdits, setRowEdits] = useState<Record<number, { draft: string; selected: boolean }>>({});
  const [cleanLevel, setCleanLevel] = useState<"light" | "standard">("light");
  const [inputKind, setInputKind] = useState<"text" | "json">(state.createInput ?? "text");
  const [jsonText, setJsonText] = useState(state.draftText);
  const [copied, setCopied] = useState(false);
  const [skillText, setSkillText] = useState("");
  const loadSkill = () => { void import("./skill-text").then((m) => setSkillText(m.SKILL_TEXT)).catch(() => {}); return import("./skill-text").then((m) => m.SKILL_TEXT).catch(() => ""); };
  const [seen, setSeen] = useState(`${state.mode}:${state.lessonId}:${state.step}`);
  const key = `${state.mode}:${state.lessonId}:${state.step === "collect" ? "collect" : ""}`;
  if (key !== seen) {
    setSeen(key);
    setTitle(state.title);
    setText(state.draftText);
    setInputKind(state.createInput ?? "text");
    setJsonText(state.draftText);
  }
  const rowsKey = state.enrichRows.map((r) => r.sentenceNumber).join(",");
  const [seenRows, setSeenRows] = useState("");
  const cleanKey = state.cleanRows.map((r) => r.sentenceNumber).join(",");
  const [seenClean, setSeenClean] = useState("");
  if (cleanKey !== seenClean) {
    setSeenClean(cleanKey);
    if (state.step === "collect" && state.mode === "clean") setPicked(state.cleanRows.filter((r) => r.selected).map((r) => r.sentenceNumber));
  }
  if (rowsKey !== seenRows) {
    setSeenRows(rowsKey);
    if (state.step === "collect" && state.mode === "enrich") setPicked(state.enrichRows.filter((r) => r.selected).map((r) => r.sentenceNumber));
    if (state.step === "draft") setRowEdits(Object.fromEntries((state.mode === "clean" ? state.cleanRows : state.enrichRows).map((r) => [r.sentenceNumber, { draft: r.draft, selected: r.selected }])));
  }
  if (state.step === "idle") return null;
  const isCreate = state.mode === "create";

  return (
    <article className="guide-card" data-testid="tool-card" data-step={state.step} data-mode={state.mode ?? ""}>
      <h4>{isCreate ? (state.createOrigin?.type === "video" ? "Tạo bài từ video hoặc file âm thanh đã chép chữ" : state.createOrigin?.type === "language-reactor" ? "Nhập bài từ Language Reactor / phụ đề đã chép" : "Tạo bài mới từ văn bản") : state.mode === "enrich" ? "Dịch lại bản dịch trong bài" : state.mode === "clean" ? "Dọn lặp từ / ngập ngừng trong bài" : "Tách / gộp câu trong bài"}</h4>
      {busy && state.step === "collect" && (
        <div className="card-actions" role="status">
          <span>Đang sinh bản nháp… chờ quá lâu sẽ tự dừng.</span>
          <button type="button" className="btn" onClick={() => (host.onForceCancel ? host.onForceCancel() : onEvent({ type: "CANCEL" }))}>Hủy, không ghi</button>
        </div>
      )}
      {isCreate && state.createOrigin?.type === "video" && <p>App không đọc được video trực tiếp. Hãy chép phụ đề ở tab video (hoặc tải file phụ đề) rồi dán vào đây — mỗi câu một dòng, hoặc dạng Câu gốc | Bản dịch.</p>}
      {isCreate && state.createOrigin?.type === "language-reactor" && <p>Ở Language Reactor, chọn câu Anh cần học rồi chép hoặc tải phụ đề (.srt) và dán vào đây — mỗi câu một dòng, hoặc dạng Câu gốc | Bản dịch. App không tự lấy nội dung từ tab khác.</p>}
      {state.step === "collect" && !isCreate && lessons.length === 0 && <p role="status">Thư viện chưa có bài nào. Hãy tạo bài mới trước, rồi quay lại chọn bài ở đây.</p>}
      {state.step === "collect" && isCreate && (
        <>
          <p>Chọn cách nhập bài:</p>
          <div className="card-actions" role="group" aria-label="Cách nhập bài">
            <button type="button" className={inputKind === "text" ? "btn primary" : "btn"} aria-pressed={inputKind === "text"} onClick={() => setInputKind("text")}>Dán văn bản</button>
            <button type="button" className={inputKind === "json" ? "btn primary" : "btn"} aria-pressed={inputKind === "json"} onClick={() => setInputKind("json")}>Dán JSON từ AI</button>
          </div>
          {inputKind === "text" ? (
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
            </>
          ) : (
            <>
              <p>1. Bấm “Chép câu lệnh mẫu” dưới đây. 2. Dán câu lệnh vào chat AI bên ngoài (Gemini, ChatGPT…) kèm nội dung hoặc phụ đề cần học. 3. Chép JSON AI trả về, dán lại vào ô dưới đây.</p>
              <button type="button" className="btn" disabled={busy} onClick={() => { void loadSkill().then((t) => navigator.clipboard?.writeText(t)).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }).catch(() => {}); }}>{copied ? "Đã chép — dán vào chat AI kia" : "Chép câu lệnh mẫu"}</button>
              <details onClick={() => { if (!skillText) loadSkill(); }}>
                <summary>Câu lệnh mẫu cho AI ngoài</summary>
                <pre>{skillText || "Đang tải câu lệnh mẫu…"}</pre>
              </details>
              <label>
                Dán JSON AI đã tạo
                <textarea className="input" style={areaStyle} value={jsonText} onChange={(e) => setJsonText(e.target.value)} aria-label="Dán JSON AI đã tạo" />
              </label>
            </>
          )}
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            {inputKind === "json"
              ? <button type="button" className="btn primary" disabled={busy || !jsonText.trim()} onClick={() => onEvent({ type: "SUBMIT_CREATE_JSON", json: jsonText })}>Xem tóm tắt</button>
              : <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SUBMIT_CREATE", title, text })}>Xem tóm tắt</button>}
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "collect" && !isCreate && state.mode !== "enrich" && state.mode !== "clean" && (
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
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}

      {state.step === "collect" && state.mode === "enrich" && (
        <>
          <p>Chọn bài trong thư viện rồi chọn các câu cần dịch lại (hoặc để mặc định các câu chưa có bản dịch). Bản nháp sẽ hiện để bạn sửa trước khi ghi.</p>
          <label>
            Chọn bài
            <select className="input" value={state.lessonId} aria-label="Chọn bài trong thư viện" onChange={(e) => { if (e.target.value) onEvent({ type: "SELECT_LESSON", lessonId: e.target.value }); }}>
              <option value="">— Chưa chọn bài —</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title} ({l.pairs.length} câu)</option>)}
            </select>
          </label>
          {state.lessonId && state.enrichRows.map((r) => (
            <label key={r.sentenceNumber}>
              <input type="checkbox" checked={picked.includes(r.sentenceNumber)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.sentenceNumber] : picked.filter((n) => n !== r.sentenceNumber))} /> Câu {r.sentenceNumber}: {r.english}{r.oldVi ? "" : " (chưa có bản dịch)"}
            </label>
          ))}
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy || !state.lessonId} onClick={() => onEvent({ type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: picked })}>Sinh bản nháp</button>
            <button type="button" className="btn" onClick={() => (busy && host.onForceCancel ? host.onForceCancel() : onEvent({ type: "CANCEL" }))}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "draft" && state.mode === "enrich" && (
        <>
          <p>Kiểm tra và sửa từng bản nháp cạnh bản dịch cũ. Bỏ chọn câu không muốn ghi. Chưa có gì được ghi cho tới khi bạn xác nhận.</p>
          {state.enrichRows.map((r) => {
            const edit = rowEdits[r.sentenceNumber] ?? { draft: r.draft, selected: r.selected };
            return (
              <div key={r.sentenceNumber}>
                <label>
                  <input type="checkbox" checked={edit.selected} onChange={(e) => setRowEdits({ ...rowEdits, [r.sentenceNumber]: { ...edit, selected: e.target.checked } })} /> Câu {r.sentenceNumber}: {r.english}
                </label>
                <p>Bản dịch cũ: {r.oldVi || "(trống)"}</p>
                {r.longSource && <p role="status">Câu dài trên 500 ký tự: bản nháp tự sinh có thể bị cắt, hãy kiểm tra tay.</p>}
                {r.source === "manual" && <p role="status">Chưa dịch lại bằng AI — bản nháp đang giữ bản cũ, hãy sửa tay hoặc bỏ chọn câu này.</p>}
                {r.reason && <p>Lý do: {r.reason}</p>}
                <label>Bản nháp<textarea className="input" style={areaStyle} value={edit.draft} onChange={(e) => setRowEdits({ ...rowEdits, [r.sentenceNumber]: { ...edit, draft: e.target.value } })} aria-label={`Bản nháp câu ${r.sentenceNumber}`} /></label>
              </div>
            );
          })}
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SUBMIT_ENRICH_DRAFTS", rows: Object.entries(rowEdits).map(([n, e]) => ({ sentenceNumber: Number(n), draft: e.draft, selected: e.selected })) })}>Xem tóm tắt</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "collect" && state.mode === "clean" && (
        <>
          <p>Chọn bài trong thư viện rồi chọn các câu cần dọn (hoặc tất cả các câu đã có lặp từ/ngập ngừng). Mức nhẹ dọn ngay trên máy, kể cả khi không có Worker; mức chuẩn thêm AI từng câu và tự loại bản nháp lệch độ dài, giữ lại bản nhẹ. Bản nháp sẽ hiện để bạn sửa trước khi ghi.</p>
          <label>
            Chọn bài
            <select className="input" value={state.lessonId} aria-label="Chọn bài trong thư viện" onChange={(e) => { if (e.target.value) onEvent({ type: "SELECT_LESSON", lessonId: e.target.value }); }}>
              <option value="">— Chưa chọn bài —</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title} ({l.pairs.length} câu)</option>)}
            </select>
          </label>
          {state.lessonId && (
            <>
              <label>Mức dọn
                <select className="input" value={cleanLevel} aria-label="Mức dọn" onChange={(e) => setCleanLevel(e.target.value === "standard" ? "standard" : "light")}>
                  <option value="light">Nhẹ — tại máy, không cần mạng</option>
                  <option value="standard">Chuẩn — thêm AI từng câu</option>
                </select>
              </label>
              <label><input type="checkbox" checked={picked.length > 0 && picked.length === state.cleanRows.length} onChange={(e) => setPicked(e.target.checked ? state.cleanRows.map((r) => r.sentenceNumber) : [])} /> Chọn tất cả các câu</label>
              {state.cleanRows.map((r) => (
                <label key={r.sentenceNumber}>
                  <input type="checkbox" checked={picked.includes(r.sentenceNumber)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.sentenceNumber] : picked.filter((n) => n !== r.sentenceNumber))} /> Câu {r.sentenceNumber}: {r.original}
                </label>
              ))}
            </>
          )}
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy || !state.lessonId} onClick={() => onEvent({ type: "SUBMIT_CLEAN_SELECTION", sentenceNumbers: picked, level: cleanLevel })}>Sinh bản nháp</button>
            <button type="button" className="btn" onClick={() => (busy && host.onForceCancel ? host.onForceCancel() : onEvent({ type: "CANCEL" }))}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "draft" && state.mode === "clean" && (
        <>
          <p>Kiểm tra và sửa từng bản đã dọn cạnh câu gốc. Bỏ chọn câu không muốn ghi. Chưa có gì được ghi cho tới khi bạn xác nhận.</p>
          {state.cleanRows.map((r) => {
            const edit = rowEdits[r.sentenceNumber] ?? { draft: r.draft, selected: r.selected };
            return (
              <div key={r.sentenceNumber}>
                <label>
                  <input type="checkbox" checked={edit.selected} onChange={(e) => setRowEdits({ ...rowEdits, [r.sentenceNumber]: { ...edit, selected: e.target.checked } })} /> Câu {r.sentenceNumber}: {r.original}
                </label>
                {r.reason && <p role="status">{r.reason}</p>}
                <label>Bản đã dọn<textarea className="input" style={areaStyle} value={edit.draft} onChange={(e) => setRowEdits({ ...rowEdits, [r.sentenceNumber]: { ...edit, draft: e.target.value } })} aria-label={`Bản đã dọn câu ${r.sentenceNumber}`} /></label>
              </div>
            );
          })}
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SUBMIT_CLEAN_DRAFTS", rows: Object.entries(rowEdits).map(([n, e]) => ({ sentenceNumber: Number(n), draft: e.draft, selected: e.selected })) })}>Xem tóm tắt</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "confirm" && (
        <>
          <p role="status">
            {state.mode === "clean"
              ? `Sẽ dọn ${state.cleanRows.filter((r) => r.selected && r.draft.trim() !== r.original.trim()).length} câu của “${state.lessonTitle}”. Bản gốc của mỗi câu được giữ trong ghi chú (note) của câu đó để xem lại; không có nút hoàn tác tự động. Chưa có gì được ghi cho tới khi bạn xác nhận.`
              : state.mode === "enrich"
              ? `Sẽ ghi bản dịch mới cho ${state.enrichRows.filter((r) => r.selected).length} câu đã chọn của “${state.lessonTitle}”. Câu cũ rỗng sẽ không khôi phục được bằng Hoàn tác. Chưa có gì được ghi cho tới khi bạn xác nhận.`
              : isCreate
              ? `Sẽ tạo bài mới “${state.title.trim() || state.sentences[0]?.text?.slice(0, 48) || ""}” gồm ${state.sentences.length} câu. Chưa có gì được ghi cho tới khi bạn xác nhận.`
              : `Sẽ thay ${state.oldCount} câu cũ của “${state.lessonTitle}” bằng ${state.sentences.length} câu mới. Bản cũ được giữ làm backup một mức để hoàn tác. Chưa có gì được ghi cho tới khi bạn xác nhận.`}
          </p>
          {state.warnings?.map((w, i) => <p key={i} role="status">Lưu ý: {w}</p>)}
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "CONFIRM" })}>Xác nhận ghi</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "BACK_TO_COLLECT" })}>Quay lại sửa</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "working" && <p role="status">Đang ghi…</p>}
      {state.step === "restoreConfirm" && (
        <>
          <p role="alert">{state.mode === "enrich" ? "Khôi phục bản dịch cũ của các câu vừa ghi? Câu cũ rỗng không khôi phục được." : "Khôi phục các câu trước khi tách/gộp? Bài sẽ về đúng bản cũ."}</p>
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
              : state.mode === "clean"
                ? `Đã dọn ${state.resultCount} câu của “${state.lessonTitle}”. Muốn xem bản gốc, mở từng câu đã dọn và xem trong ghi chú (note) của câu — trợ lý không tự khôi phục, cũng không có nút hoàn tác tự động cho dọn câu.`
                : state.mode === "enrich"
                ? `Đã ghi bản dịch mới cho ${state.resultCount} câu của “${state.lessonTitle}”.${state.unrestorableCount ? ` ${state.unrestorableCount} câu cũ rỗng không khôi phục được bằng Hoàn tác.` : ""}`
                : isCreate
                ? `Đã tạo bài “${state.resultTitle}” gồm ${state.resultCount} câu.`
                : `Đã thay câu của “${state.lessonTitle}”: ${state.oldCount} câu cũ → ${state.resultCount} câu mới. Bản cũ đã được giữ làm backup.`}
          </p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => onOpenLesson(state.resultLessonId || state.lessonId)}>Mở bài</button>
            {!state.restored && (isCreate || state.mode === "clean" ? false : state.mode === "enrich" ? state.enrichSnapshot.some((s) => s.oldVi.trim()) : true) && (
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
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}
    </article>
  );
}

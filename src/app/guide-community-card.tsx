"use client";

import { useEffect, useState } from "react";
import { LEVELS, LEVEL_LABEL, type Level, REASON_LABEL, REPORT_REASONS, type ReportReason, whyNotPublishable } from "@/lib/community";
import { alreadyImported, directoryContact } from "@/lib/community-api";
import type { CommunityEvent, CommunityState } from "@/lib/guide/flow/community-types";
import type { Lesson } from "@/lib/lessons";

const NAME_KEY = "kwankii.publisher.name";
const IP_NOTE_KEY = "kwankii.community.ipnote.v1";

type Props = {
  state: CommunityState;
  busy: boolean;
  lessons: Lesson[];
  onEvent: (event: CommunityEvent) => void;
  /** Sends the learner to the Cloudflare setup flow. */
  onSetup: () => void;
};

const TITLE = { publish: "Đăng bài", unpublish: "Gỡ bài", search: "Bài cộng đồng" } as const;

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/** The card for the public lessons flows. It shows what is happening and sends events; the flow decides what is allowed. */
export function CommunityCard({ state, busy, lessons, onEvent, onSetup }: Props) {
  const [level, setLevel] = useState("");
  const [topic, setTopic] = useState("");
  const [name, setName] = useState(readName);
  const [rights, setRights] = useState(false);
  const [reason, setReason] = useState<ReportReason>("copyright");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [warn, setWarn] = useState<string | null>(null);

  useEffect(() => {
    if (state.step !== "reason") return;
    let live = true;
    directoryContact().then((value) => { if (live) setContact(value); });
    return () => { live = false; };
  }, [state.step]);

  const flow = state.flow;
  if (!flow) return null;
  const chosen = lessons.find((lesson) => lesson.id === state.lessonId);
  const close = <button className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Đóng</button>;
  const closeQuiet = <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Đóng</button>;

  const importOne = (key: string) => {
    if (localStorage.getItem(IP_NOTE_KEY)) return onEvent({ type: "IMPORT", key });
    setWarn(key);
  };
  const confirmImport = () => {
    localStorage.setItem(IP_NOTE_KEY, "1");
    const key = warn;
    setWarn(null);
    if (key) onEvent({ type: "IMPORT", key });
  };

  return (
    <article className="guide-card" data-testid="community-card" data-flow={flow} data-step={state.step}>
      <h4>{TITLE[flow]}</h4>
      {busy && <p role="status">Đang xử lý…</p>}

      {state.step === "blocked" && (
        <>
          <p role="alert" className="guide-error">{state.error}</p>
          <div className="card-actions">
            {flow !== "search" && <button className="btn primary" onClick={onSetup}>Cài Cloudflare từng bước</button>}
            {close}
          </div>
        </>
      )}

      {state.step === "pick" && flow === "publish" && (() => {
        const open = lessons.filter((lesson) => !lesson.published && !whyNotPublishable(lesson));
        const skipped = lessons.filter((lesson) => !lesson.published && whyNotPublishable(lesson)).length;
        return (
          <>
            <p>Chọn bài muốn đăng cho mọi người.</p>
            {open.length === 0 && <p>Chưa có bài nào đủ điều kiện. Một bài cần có bản dịch cho mọi câu.</p>}
            <div className="guide-choices">
              {open.map((lesson) => (
                <button key={lesson.id} className="btn" onClick={() => onEvent({ type: "CHOOSE", lessonId: lesson.id })}>{lesson.title} ({lesson.pairs.length} câu)</button>
              ))}
            </div>
            {skipped > 0 && <p className="guide-note">{skipped} bài chưa đủ điều kiện: thiếu bản dịch, quá dài hoặc mã cũ.</p>}
            <div className="card-actions">{closeQuiet}</div>
          </>
        );
      })()}

      {state.step === "pick" && flow === "unpublish" && (() => {
        const open = lessons.filter((lesson) => lesson.published);
        return (
          <>
            <p>Chọn bài muốn gỡ khỏi danh sách công khai.</p>
            {open.length === 0 && <p>Bạn chưa đăng bài nào từ máy này.</p>}
            <div className="guide-choices">
              {open.map((lesson) => (
                <button key={lesson.id} className="btn" onClick={() => onEvent({ type: "CHOOSE", lessonId: lesson.id })}>{lesson.title}</button>
              ))}
            </div>
            <div className="card-actions">{close}</div>
          </>
        );
      })()}

      {state.step === "confirm" && flow === "publish" && (
        <>
          <p><strong>{chosen?.title}</strong>: {chosen?.pairs.length} câu, tiếng Anh với bản dịch tiếng Việt.</p>
          <p className="guide-note">Sẽ đăng: tên bài, các cặp câu, cấp độ, chủ đề và tên hiển thị nếu bạn nhập. Không đăng bản ghi âm, giọng đã lưu hay tiến độ học.</p>
          <label>Cấp độ{" "}
            <select aria-label="Cấp độ" value={level} onChange={(event) => setLevel(event.target.value)}>
              <option value="">Không ghi</option>
              {LEVELS.map((item: Level) => <option key={item} value={item}>{LEVEL_LABEL[item]}</option>)}
            </select>
          </label>
          <input aria-label="Chủ đề" className="input" value={topic} maxLength={60} placeholder="Chủ đề (không bắt buộc)" onChange={(event) => setTopic(event.target.value)} />
          <input aria-label="Tên hiển thị" className="input" value={name} maxLength={40} placeholder="Tên hiển thị (không bắt buộc)" onChange={(event) => setName(event.target.value)} />
          <p className="guide-note">Đăng bài làm địa chỉ Worker của bạn (tên.workers.dev) thành công khai. Địa chỉ này thường gắn với tên tài khoản Cloudflare của bạn.</p>
          <label>
            <input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} />
            {" "}Tôi có quyền chia sẻ nội dung này
          </label>
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          <div className="card-actions">
            <button
              className="btn primary"
              disabled={busy || !rights}
              onClick={() => {
                try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* the name is only a convenience */ }
                onEvent({ type: "CONFIRM", rights, meta: { level, topic, displayName: name } });
              }}
            >Đăng</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "BACK" })}>Quay lại</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy</button>
          </div>
        </>
      )}

      {state.step === "confirm" && flow === "unpublish" && (
        <>
          <p>Gỡ <strong>{chosen?.title}</strong> khỏi danh sách công khai? Người đã thêm bài này giữ bản của họ.</p>
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "CONFIRM", rights: false, meta: { level: "", topic: "", displayName: "" } })}>Gỡ bài</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "BACK" })}>Quay lại</button>
          </div>
        </>
      )}

      {state.step === "done" && (
        <>
          <p role="status">{state.message}</p>
          <div className="card-actions">{close}</div>
        </>
      )}

      {state.step === "failed" && (
        <>
          <p role="alert" className="guide-error">{state.error}</p>
          <div className="card-actions">{close}</div>
        </>
      )}

      {state.step === "results" && (
        <>
          <p className="guide-note">Từ khóa bạn tìm được gửi tới Directory để tìm bài.</p>
          {state.message && <p role="status">{state.message}</p>}
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          {state.results.length === 0 && <p>Chưa có bài nào khớp. Thử từ khác, hoặc gõ “tìm bài” để xem bài mới nhất.</p>}
          <div className="guide-choices">
            {state.results.map((entry) => {
              const have = alreadyImported(entry, lessons);
              return (
                <div key={entry.key} className="guide-entry" data-testid="community-entry">
                  <strong>{entry.title}</strong>
                  <div className="guide-meta">
                    {LEVEL_LABEL[entry.level as Level] && <span className="guide-pill">{LEVEL_LABEL[entry.level as Level]}</span>}
                    {[entry.topic, `${entry.sentence_count} câu`, entry.author ? `bởi ${entry.author}` : ""].filter(Boolean).join(" · ")}
                  </div>
                  {warn === entry.key ? (
                    <>
                      <p className="guide-note">Khi thêm bài, máy bạn tải bài từ Worker của người đăng. Người đó có thể thấy địa chỉ IP của bạn, như khi mở một đường link bất kỳ.</p>
                      <div className="card-actions">
                        <button className="btn primary" disabled={busy} onClick={confirmImport}>Đã hiểu, thêm bài</button>
                        <button className="btn quiet" onClick={() => setWarn(null)}>Thôi</button>
                      </div>
                    </>
                  ) : (
                    <div className="card-actions">
                      <button className="btn" disabled={busy || have} onClick={() => importOne(entry.key)}>{have ? "Đã có trong Thư viện" : "Thêm vào thư viện"}</button>
                      <button className="btn" disabled={busy} onClick={() => onEvent({ type: "REPORT", key: entry.key })}>Báo cáo</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="card-actions">
            {state.results.length < state.total && <button className="btn" disabled={busy} onClick={() => onEvent({ type: "MORE" })}>Xem thêm</button>}
            {closeQuiet}
          </div>
        </>
      )}

      {state.step === "reason" && (
        <>
          <p>Vì sao bạn báo bài này?</p>
          <div className="guide-choices">
            {REPORT_REASONS.map((item) => (
              <label key={item}>
                <input type="radio" name="report-reason" checked={reason === item} onChange={() => setReason(item)} />
                {" "}{REASON_LABEL[item]}
              </label>
            ))}
          </div>
          <input aria-label="Ghi chú" className="input" value={note} maxLength={200} placeholder="Ghi chú (không bắt buộc)" onChange={(event) => setNote(event.target.value)} />
          {contact && <p className="guide-note">Chủ bản quyền có thể gửi yêu cầu gỡ bài tới: {contact}</p>}
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "REASON", reason, note })}>Gửi báo cáo</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "BACK" })}>Quay lại</button>
          </div>
        </>
      )}
    </article>
  );
}

"use client";

import type { ScheduleFlowEvent, ScheduleFlowState } from "@/lib/guide/flow/schedule-flow";

export function ScheduleCard({ state, busy, onEvent }: { state: ScheduleFlowState; busy: boolean; onEvent: (event: ScheduleFlowEvent) => void }) {
  if (state.step === "idle") return null;

  return (
    <article className="guide-card" data-testid="schedule-card" data-step={state.step}>
      <h4>Lịch ôn</h4>
      {state.step === "confirm" && (
        <>
          <p>
            {state.enabled
              ? "Lịch ôn đang bật. Tab Lịch ôn nằm giữa Học và Thư viện, hiện câu sắp tới hạn và đã học."
              : "Bật Lịch ôn để thấy câu sắp tới hạn và lịch sử từng câu đã nghe. Mỗi lần Ổn, hạn ôn tiếp theo dài hơn."}
          </p>
          {state.error && <p role="alert">{state.error}</p>}
          <p className="guide-note">{state.enabled ? "Áp dụng để tắt. Hủy không đổi gì." : "Áp dụng để bật. Hủy không đổi gì."}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "TOGGLE" })}>
              {state.enabled ? "Áp dụng: Tắt Lịch ôn" : "Áp dụng: Bật Lịch ôn"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "done" && (
        <>
          <p>{state.enabled ? "Đã bật Lịch ôn. Mở tab Lịch ôn ở thanh dưới để xem." : "Đã tắt nhắc ôn. Tab Lịch ôn vẫn hiện ở thanh dưới; bật lại công tắc ngay trên trang Lịch ôn."}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => onEvent({ type: "CANCEL" })}>Xong</button>
          </div>
        </>
      )}
    </article>
  );
}

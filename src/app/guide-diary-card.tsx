"use client";

import type { DiaryFlowEvent, DiaryFlowState } from "@/lib/guide/flow/diary-flow";

export function DiaryCard({ state, busy, onEvent }: { state: DiaryFlowState; busy: boolean; onEvent: (event: DiaryFlowEvent) => void }) {
  if (state.step === "idle") return null;

  return (
    <article className="guide-card" data-testid="diary-card" data-step={state.step}>
      <h4>Nhật ký học</h4>
      {state.step === "confirm" && (
        <>
          <p>
            {state.enabled
              ? "Nhật ký đang bật. Tab Nhật ký nằm giữa Học và Thư viện, hiện quá khứ đã học và lịch ôn tới mười năm."
              : "Bật Nhật ký để thấy quá trình học theo ngày giờ và lịch nhắc lại tới mười năm."}
          </p>
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "TOGGLE" })}>
              {state.enabled ? "Tắt Nhật ký" : "Bật Nhật ký"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
      {state.step === "done" && (
        <>
          <p>{state.enabled ? "Đã bật Nhật ký. Mở tab Nhật ký ở thanh dưới để xem dòng học của bạn." : "Đã tắt Nhật ký. Tab Nhật ký không còn hiện ở thanh dưới."}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => onEvent({ type: "CANCEL" })}>Xong</button>
          </div>
        </>
      )}
    </article>
  );
}

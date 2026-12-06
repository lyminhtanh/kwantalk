"use client";

import type { DriveEvent, DriveState } from "@/lib/guide/flow/drive-flow";

export function DriveCard({ state, busy, onEvent }: { state: DriveState; busy: boolean; onEvent: (event: DriveEvent) => void }) {
  if (state.step === "idle") return null;

  return (
    <article className="guide-card" data-testid="drive-card" data-step={state.step}>
      <h4>Đồng bộ thiết bị</h4>
      {state.step === "choose" && (
        <>
          <p>Bạn muốn đồng bộ bài và tiến độ bằng đường nào?</p>
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "CHOOSE_DRIVE" })}>Google Drive — dễ nhất</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CHOOSE_CLOUDFLARE" })}>Cloudflare của tôi</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
      {state.step === "confirm" && state.enabled && (
        <>
          <p>Đang bật với {state.email || "tài khoản Google của bạn"}. Thư mục Kwankii trong Drive chứa mục sync cho bài và tiến độ, mục audio cho âm thanh.</p>
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SYNC_NOW" })}>Đồng bộ ngay</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
      {state.step === "confirm" && !state.enabled && (
        <>
          <p>Đăng nhập Google để đồng bộ vào thư mục Kwankii trong Drive của bạn. App chỉ dùng tệp do app tạo. Âm thanh bật sẵn, tắt riêng được trong Cài đặt.</p>
          {state.error && <p role="alert">{state.error}</p>}
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "CONNECT" })}>Đăng nhập Google</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
      {state.step === "working" && <p role="status">Đang đăng nhập và chuẩn bị thư mục Kwankii…</p>}
      {state.step === "done" && state.viaCloudflare && (
        <>
          <p>Vào Cài đặt, bật Đồng bộ bài học và tiến độ trong mục Cloudflare của bạn. Worker phải có sẵn tính năng đồng bộ.</p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => onEvent({ type: "CANCEL" })}>Xong</button>
          </div>
        </>
      )}
      {state.step === "done" && !state.viaCloudflare && (
        <>
          <p>Đã bật đồng bộ Drive. App sẽ đồng bộ ngay trong nền. Mở Cài đặt để thấy tài khoản Google, hoặc mở thư mục Kwankii trong Drive để kiểm tra tệp.</p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => onEvent({ type: "CANCEL" })}>Xong</button>
          </div>
        </>
      )}
      {state.step === "failed" && (
        <>
          <p role="alert">{state.error}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "RETRY" })}>Thử lại</button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Để sau</button>
          </div>
        </>
      )}
    </article>
  );
}

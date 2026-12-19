"use client";

import type { VaultEvent, VaultState } from "@/lib/guide/flow/vault-flow";

/** The card for turning Ngăn bài (language-pair vaults) on or off. It only shows the state and sends events; the flow decides the rest. */
export function VaultCard({ state, busy, onEvent }: { state: VaultState; busy: boolean; onEvent: (event: VaultEvent) => void }) {
  if (state.step === "idle") return null;

  return (
    <article className="guide-card" data-testid="vault-card" data-step={state.step}>
      <h4>Ngăn bài theo ngôn ngữ</h4>
      {state.step === "confirm" && (
        <>
          <p>
            {state.enabled
              ? "Ngăn bài đang bật. Thư viện hiện bộ chọn Ngăn và màn Thêm bài cho chọn cặp ngôn ngữ."
              : "Ngăn bài đang tắt. Bật lên để tách bài theo cặp ngôn ngữ, như Việt–Anh, Việt–Nhật hay Nhật–Trung."}
          </p>
          {state.error && <p role="alert">{state.error}</p>}
          <p className="guide-note">{state.enabled ? "Áp dụng để tắt. Hủy không đổi gì." : "Áp dụng để bật. Hủy không đổi gì."}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEvent({ type: "TOGGLE" })}>
              {state.enabled ? "Áp dụng: Tắt Ngăn bài" : "Áp dụng: Bật Ngăn bài"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy, không ghi</button>
          </div>
        </>
      )}
      {state.step === "done" && (
        <>
          <p>{state.enabled ? "Đã bật Ngăn bài. Mở Thư viện để thấy bộ chọn Ngăn." : "Đã tắt Ngăn bài. Thư viện hiện mọi bài chung như cũ."}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={() => onEvent({ type: "CANCEL" })}>Xong</button>
          </div>
        </>
      )}
    </article>
  );
}

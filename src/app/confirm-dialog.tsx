"use client";

import { useEffect, useRef, useState } from "react";
import { t, type UiLang } from "@/lib/i18n";
import { useDialogFocus } from "./use-dialog-focus";

type ConfirmRequest = { detail: string; danger: boolean; resolve: (ok: boolean) => void };

/** In-app replacement for window.confirm (audit C-interactions #2).
 * Dispatch a request; <ConfirmHost/> (mounted in Settings) renders an
 * alertdialog with safe initial focus on Cancel and resolves the promise. */
export function confirmInApp(detail: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<ConfirmRequest>("kwankii:confirm", { detail: { detail, danger, resolve } }));
  });
}

export function ConfirmHost({ uiLang }: { uiLang: UiLang }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const settled = useRef(false);
  const dialogRef = useDialogFocus(Boolean(request), () => answer(false));

  useEffect(() => {
    const onConfirm = (event: Event) => {
      if (request) request.resolve(false);
      settled.current = false;
      setRequest((event as CustomEvent<ConfirmRequest>).detail);
    };
    window.addEventListener("kwankii:confirm", onConfirm);
    return () => window.removeEventListener("kwankii:confirm", onConfirm);
  }, [request]);

  function answer(ok: boolean) {
    if (!request || settled.current) return;
    settled.current = true;
    request.resolve(ok);
    setRequest(null);
  }

  if (!request) return null;
  return (
    <div className="modal-backdrop" data-testid="confirm-dialog-backdrop" onClick={() => answer(false)}>
      <div ref={(el) => { dialogRef.current = el; }} className={`modal${request.danger ? " lib-delete-confirm" : ""}`} role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-desc" data-testid="confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <h3 id="confirm-dialog-title">{t(uiLang, request.danger ? "settings.confirmDelete" : "settings.confirmOk")}</h3>
        <p id="confirm-dialog-desc">{request.detail}</p>
        <div className="lib-delete-confirm-actions">
          <button type="button" className="btn" autoFocus onClick={() => answer(false)}>{t(uiLang, "webmcp.cancel")}</button>
          <button type="button" className={`btn ${request.danger ? "danger lib-delete-confirm-yes" : "primary"}`} data-testid="confirm-dialog-yes" onClick={() => answer(true)}>{t(uiLang, request.danger ? "settings.confirmDelete" : "settings.confirmOk")}</button>
        </div>
      </div>
    </div>
  );
}

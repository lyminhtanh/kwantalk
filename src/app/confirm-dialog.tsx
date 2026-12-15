"use client";

import { useEffect, useRef, useState } from "react";
import { t, type UiLang } from "@/lib/i18n";
import { useDialogFocus } from "./use-dialog-focus";

type ConfirmRequest = { detail: string; danger: boolean; resolve: (ok: boolean) => void };

/** The host chunk lazy-loads, so a confirm requested on first mount (e.g. a
 * #cloud=/#feed= link effect) can fire before the host exists. Requests queue
 * in module state and drain when the host registers. */
let hostHandler: ((request: ConfirmRequest) => void) | null = null;
const queued: ConfirmRequest[] = [];

/** In-app replacement for window.confirm (audit C-interactions #2).
 * Resolves via <ConfirmHost/> (mounted in Settings): an alertdialog with safe
 * initial focus on Cancel. Queues until the lazy host chunk registers. */
export function confirmInApp(detail: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    const request: ConfirmRequest = { detail, danger, resolve };
    if (hostHandler) hostHandler(request);
    else queued.push(request);
  });
}

export function ConfirmHost({ uiLang }: { uiLang: UiLang }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const settled = useRef(false);
  const dialogRef = useDialogFocus(Boolean(request), () => answer(false));

  useEffect(() => {
    const onConfirm = (req: ConfirmRequest) => {
      if (request) request.resolve(false);
      settled.current = false;
      setRequest(req);
    };
    hostHandler = onConfirm;
    while (queued.length) onConfirm(queued.shift() as ConfirmRequest);
    return () => { if (hostHandler === onConfirm) hostHandler = null; };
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
        <h3 id="confirm-dialog-title">{t(uiLang, request.danger ? "settings.confirmDelete" : "card.resume")}</h3>
        <p id="confirm-dialog-desc">{request.detail}</p>
        <div className="lib-delete-confirm-actions">
          <button type="button" className="btn" autoFocus onClick={() => answer(false)}>{t(uiLang, "webmcp.cancel")}</button>
          <button type="button" className={`btn ${request.danger ? "danger lib-delete-confirm-yes" : "primary"}`} data-testid="confirm-dialog-yes" onClick={() => answer(true)}>{t(uiLang, request.danger ? "settings.confirmDelete" : "card.resume")}</button>
        </div>
      </div>
    </div>
  );
}

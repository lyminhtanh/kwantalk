"use client";

import type { Ref } from "react";
import { t, tx, type UiLang } from "@/lib/i18n";

/** ADR 0148: confirmation dialog for WebMCP writes, lazily loaded from
 * providers so it (and the adapter) stay out of the home chunk. */
export function WebmcpConfirmDialog({
  uiLang,
  detail,
  dialogRef,
  onAnswer,
}: {
  uiLang: UiLang;
  detail: string;
  dialogRef: Ref<HTMLDivElement>;
  onAnswer: (ok: boolean) => void;
}) {
  return (
    <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onAnswer(false); }}>
      <div ref={dialogRef} className="modal" role="alertdialog" aria-modal="true" aria-labelledby="webmcp-confirm-title">
        <h3 id="webmcp-confirm-title">{t(uiLang, "webmcp.confirmTitle")}</h3>
        <p>{tx(uiLang, "webmcp.confirmBody", { detail })}</p>
        <div className="lib-delete-confirm-actions">
          <button type="button" className="btn" onClick={() => onAnswer(false)}>{t(uiLang, "webmcp.cancel")}</button>
          <button type="button" className="btn" onClick={() => onAnswer(true)}>{t(uiLang, "webmcp.apply")}</button>
        </div>
      </div>
    </div>
  );
}

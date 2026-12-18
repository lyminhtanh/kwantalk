"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { t, type UiLang } from "@/lib/i18n";
import { queryMicPermission, requestMicPermission } from "@/lib/mic-permission";

export function MicPermissionGate({ uiLang, testId, onResolved, onOpenSettings }: {
  uiLang: UiLang;
  testId: string;
  onResolved: (granted: boolean) => void;
  onOpenSettings: () => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const resolved = useRef(false);
  const onResolvedRef = useRef(onResolved);
  useEffect(() => { onResolvedRef.current = onResolved; }, [onResolved]);
  const finish = useCallback((granted: boolean) => {
    if (resolved.current) return;
    resolved.current = true;
    onResolvedRef.current(granted);
  }, []);

  useEffect(() => {
    let alive = true;
    let status: PermissionStatus | null = null;
    const check = async () => {
      if (await queryMicPermission() === "granted" && alive) finish(true);
    };
    const visibility = () => { if (document.visibilityState === "visible") void check(); };
    void navigator.permissions?.query({ name: "microphone" as PermissionName }).then((value) => {
      if (!alive) return;
      status = value;
      status.addEventListener("change", check);
      void check();
    }).catch(() => undefined);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      alive = false;
      status?.removeEventListener("change", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [finish]);

  async function retry() {
    setRetrying(true);
    const granted = await requestMicPermission();
    setRetrying(false);
    finish(granted);
  }

  return (
    <div className="mic-gate-banner" data-testid={testId} role="alert">
      <p>{t(uiLang, "practice.micGateTitle")}</p>
      <p>{t(uiLang, "practice.micGateDesc")}</p>
      <div className="card-actions">
        <button type="button" className="btn" data-testid={`${testId}-open`} onClick={onOpenSettings}>{t(uiLang, "practice.micGateOpen")}</button>
        <button type="button" className="btn primary" data-testid={`${testId}-retry`} disabled={retrying} onClick={() => void retry()}>{t(uiLang, "practice.micGateRetry")}</button>
        <button type="button" className="btn" data-testid={`${testId}-skip`} disabled={retrying} onClick={() => finish(false)}>{t(uiLang, "practice.micGateSkip")}</button>
      </div>
    </div>
  );
}

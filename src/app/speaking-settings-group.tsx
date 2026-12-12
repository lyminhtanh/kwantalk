"use client";
// Speaking-mode group for the playback-settings sheet (ADR 0143), kept in its
// own lazy chunk with route-local strings so neither lands in the home
// initial JS (perf gate). Consent / on-device pack / mic logic unchanged.
import { useEffect, useState } from "react";
import { t, type UiLang } from "@/lib/i18n";
import { TRANSCRIBERS, type Availability } from "@/lib/transcribe";
import { useLessons } from "./providers";

const STRINGS: Record<UiLang, { groupLabel: string; sub: string; installPackNeeded: string; installing: string; installPack: string; consent: string; toggle: string }> = {
  vi: {
    groupLabel: "Chế độ nói",
    sub: "Trong lúc nghỉ, mic nghe bạn nói câu tiếng Anh và app so với câu đúng. Kết quả chỉ cho biết máy có hiểu bạn không, không phải điểm phát âm. Nên dùng tai nghe để giọng đọc không lọt vào mic. Giọng của bạn không được lưu.",
    installPackNeeded: "Cần gói nhận dạng tiếng Anh để chạy trên máy.",
    installing: "Đang cài…",
    installPack: "Cài gói nhận dạng",
    consent: "Tôi đồng ý để trình duyệt gửi âm thanh tới dịch vụ nhận dạng của nhà cung cấp trình duyệt (chưa có chế độ chạy trên máy).",
    toggle: "Bật chế độ nói",
  },
  en: {
    groupLabel: "Speaking mode",
    sub: "During the pause, the microphone hears you say the English sentence and the app compares it with the correct one. The result only shows whether the machine understood you, not how good your pronunciation is. Use headphones so the spoken voice does not leak into the mic. Your voice is not stored.",
    installPackNeeded: "An English recognition pack is needed to run on-device.",
    installing: "Installing…",
    installPack: "Install pack",
    consent: "I agree to let the browser send audio to the browser vendor's recognition service (no on-device mode yet).",
    toggle: "Turn on speaking mode",
  },
};

export function SpeakingSettingsGroup() {
  const { speaking, setSpeaking, setSpeakingPrompt, setNotice, uiLang } = useLessons();
  const s = STRINGS[uiLang];
  const transcriber = TRANSCRIBERS[0];
  const [supported, setSupported] = useState(false);
  const [availability, setAvailability] = useState<Availability | "checking">("checking");
  const [consent, setConsent] = useState(false);
  const [installing, setInstalling] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability is only known on the client
    setSupported(transcriber.supported());
    let alive = true;
    void transcriber.availability("en-US").then((value) => { if (alive) setAvailability(value); });
    return () => { alive = false; };
  }, [transcriber]);
  if (!supported) return null;
  const onDevice = availability === "available";
  const blocked = availability === "checking" || (!onDevice && !consent);
  async function toggle(on: boolean) {
    if (!on) return setSpeaking("off");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setSpeaking(onDevice ? "local" : "network");
      setSpeakingPrompt("on");
    } catch (error) {
      console.error("Microphone permission was not given", error);
      setNotice(t(uiLang, "speaking.micFail"));
    }
  }
  async function install() {
    setInstalling(true);
    const ok = await transcriber.install?.("en-US");
    setAvailability(ok ? await transcriber.availability("en-US") : "unavailable");
    setInstalling(false);
  }
  return (
    <div className="playback-settings-group playback-settings-speaking" data-testid="speaking-settings-group">
      <p className="playback-settings-label">{s.groupLabel}</p>
      <p className="section-sub">{s.sub}</p>
      {availability === "downloadable" && (
        <div className="setting-row">
          <span>{s.installPackNeeded}</span>
          <button className="btn" disabled={installing} onClick={() => void install()}>{installing ? s.installing : s.installPack}</button>
        </div>
      )}
      {availability !== "checking" && !onDevice && (
        <label className="consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          {s.consent}
        </label>
      )}
      <div className="setting-row">
        <label htmlFor="speaking-mode-sheet">{s.toggle}</label>
        <input id="speaking-mode-sheet" className="switch-input" type="checkbox" role="switch" aria-checked={speaking !== "off"} checked={speaking !== "off"} disabled={blocked && speaking === "off"} onChange={(event) => void toggle(event.target.checked)} />
      </div>
    </div>
  );
}

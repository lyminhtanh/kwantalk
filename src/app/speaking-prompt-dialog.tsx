"use client";
// First-listen microphone prompt (ADR 0143), kept in its own lazy chunk with
// route-local strings so neither lands in the home initial JS (perf gate).
import type { UiLang } from "@/lib/i18n";
import type { Availability } from "@/lib/transcribe";

const STRINGS = {
  vi: {
    title: "Bật micro để luyện nói?",
    body: "Trong lúc nghỉ, bạn nói lại câu tiếng Anh để máy nghe và so với câu đúng. Bạn có thể tắt bất cứ lúc nào trong Cài đặt phát.",
    consent: "Tôi đồng ý để trình duyệt gửi âm thanh tới dịch vụ nhận dạng của nhà cung cấp trình duyệt (chưa có chế độ chạy trên máy).",
    installPackNeeded: "Cần gói nhận dạng tiếng Anh để chạy trên máy.",
    on: "Bật micro luyện nói",
    off: "Chỉ nghe, không micro",
  },
  en: {
    title: "Turn on the microphone to practice speaking?",
    body: "During the pause, you repeat the English sentence so the machine can hear it and compare it with the correct one. You can turn this off anytime in Playback settings.",
    consent: "I agree to let the browser send audio to the browser vendor's recognition service (no on-device mode yet).",
    installPackNeeded: "An English recognition pack is needed to run on-device.",
    on: "Turn on mic for speaking practice",
    off: "Listen only, no mic",
  },
} as const;

export function SpeakingPromptDialog({ uiLang, availability, onAnswer }: { uiLang: UiLang; availability: Availability | "checking"; onAnswer: (on: boolean) => void }) {
  const s = STRINGS[uiLang];
  return (
    <div className="speaking-prompt-backdrop" data-testid="speaking-prompt-backdrop">
      <div className="speaking-prompt" role="dialog" aria-modal="true" aria-labelledby="speaking-prompt-title" data-testid="speaking-prompt">
        <h2 id="speaking-prompt-title">{s.title}</h2>
        <p>{s.body}</p>
        {availability !== "available" && availability !== "checking" && <p>{s.consent}</p>}
        {availability === "downloadable" && <p>{s.installPackNeeded}</p>}
        <div className="speaking-prompt-actions">
          <button type="button" className="btn primary" data-testid="speaking-prompt-on" onClick={() => onAnswer(true)}>{s.on}</button>
          <button type="button" className="btn" data-testid="speaking-prompt-off" onClick={() => onAnswer(false)}>{s.off}</button>
        </div>
      </div>
    </div>
  );
}

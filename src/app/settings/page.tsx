"use client";

import { useEffect, useState } from "react";
import { ENGINES, VoiceInfo } from "@/lib/speech";
import { applyTheme, readThemePref, ThemePref } from "@/lib/theme";
import { RATES, useLessons } from "./../providers";

const OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
  { value: "system", label: "Theo hệ thống" },
];

const VOICE_LANGS = [
  { lang: "en-US", label: "Giọng tiếng Anh", sample: "Hello, this is how I sound." },
  { lang: "vi-VN", label: "Giọng tiếng Việt", sample: "Xin chào, đây là giọng của tôi." },
] as const;

function VoicePicker({ lang, label, sample }: { lang: string; label: string; sample: string }) {
  const { voices, setVoice, speakText } = useLessons();
  const [list, setList] = useState<VoiceInfo[]>([]);
  const key = lang.split("-")[0];
  const id = `voice-${key}`;

  useEffect(() => {
    let alive = true;
    void Promise.all(ENGINES.filter((engine) => engine.supports(lang)).map((engine) => engine.listVoices(lang))).then((groups) => {
      if (alive) setList(groups.flat());
    });
    return () => {
      alive = false;
    };
  }, [lang]);

  const saved = voices[key];
  const value = list.some((voice) => voice.id === saved) ? saved : "";

  return (
    <div className="setting-row">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => setVoice(lang, event.target.value || undefined)}>
        <option value="">Mặc định của trình duyệt</option>
        {list.map((voice) => <option key={voice.id} value={voice.id}>{voice.name} ({voice.lang})</option>)}
      </select>
      <button className="btn" onClick={() => void speakText(sample, lang).catch((error: unknown) => console.error("Voice preview failed", error))}>Nghe thử</button>
    </div>
  );
}

export default function SettingsPage() {
  const { pauseScale, setPauseScale, rate, setRate, speechSupported } = useLessons();
  const [pref, setPref] = useState<ThemePref>("system");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved theme once on the client
    setPref(readThemePref());
  }, []);

  useEffect(() => {
    if (pref !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [pref]);

  function choose(value: ThemePref) {
    setPref(value);
    applyTheme(value);
  }

  return (
    <>
      <h1 className="page-title">Cài đặt</h1>

      <div className="section-head"><h2>Giao diện</h2></div>
      <div className="chips" role="radiogroup" aria-label="Chế độ giao diện">
        {OPTIONS.map((option) => (
          <button key={option.value} role="radio" aria-checked={pref === option.value} className="chip" onClick={() => choose(option.value)}>{option.label}</button>
        ))}
      </div>

      <div className="section-head"><h2>Giọng đọc</h2></div>
      <div className="setting-row">
        <label htmlFor="pause-scale">Hệ số nghỉ</label>
        <input id="pause-scale" type="number" min={0.1} max={3} step={0.1} value={pauseScale} onChange={(event) => setPauseScale(Math.min(3, Math.max(0.1, Number(event.target.value) || 1)))} />
      </div>
      {VOICE_LANGS.map((item) => <VoicePicker key={item.lang} {...item} />)}
      <div className="setting-row">
        <span>Tốc độ</span>
        <div className="chips" role="radiogroup" aria-label="Tốc độ đọc">
          {RATES.map((value) => (
            <button key={value} role="radio" aria-checked={rate === value} className="chip" onClick={() => setRate(value)}>{value}x</button>
          ))}
        </div>
      </div>

      <div className="section-head"><h2>Cài như ứng dụng</h2></div>
      <p className="section-sub">Trên Chrome Android: menu ⋮ → “Cài đặt ứng dụng”. Trên iPhone: Chia sẻ → “Thêm vào Màn hình chính”.</p>

      <p className="limits-note" data-testid="limits-note">
        Giọng đọc và dịch trong trình duyệt phụ thuộc thiết bị: cần trình duyệt có đọc giọng nói; Translator API chỉ có trên một số trình duyệt và cần HTTPS hoặc localhost. Trình duyệt thường dừng giọng khi khóa màn hình.
        {!speechSupported && " Trình duyệt này không hỗ trợ đọc giọng nói."}
      </p>
      <p className="limits-note">Bài và tiến độ chỉ lưu trong trình duyệt này. Hãy xuất file sao lưu nếu đổi máy hoặc xóa dữ liệu trình duyệt.</p>
    </>
  );
}

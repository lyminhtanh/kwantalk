"use client";

import { useEffect, useState } from "react";
import { applyTheme, readThemePref, ThemePref } from "@/lib/theme";
import { RATES, useLessons } from "./../providers";

const OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
  { value: "system", label: "Theo hệ thống" },
];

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

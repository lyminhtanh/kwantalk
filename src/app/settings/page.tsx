"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloudConfig, ENGINES, readCloudConfig, testCloudConnection, VoiceInfo, writeCloudConfig } from "@/lib/speech";
import { Availability, TRANSCRIBERS } from "@/lib/transcribe";
import { clearVoice, voiceStats } from "@/lib/voice-cache";
import { GUIDE_EVENT } from "../guide-chat";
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

function VoicePicker({ lang, label, sample, cloudOn }: { lang: string; label: string; sample: string; cloudOn: boolean }) {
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
  }, [lang, cloudOn]);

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

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

function SpeakingSettings() {
  const { speaking, setSpeaking, setNotice } = useLessons();
  const transcriber = TRANSCRIBERS[0];
  const [supported, setSupported] = useState(false);
  const [availability, setAvailability] = useState<Availability | "checking">("checking");
  const [consent, setConsent] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability is only known on the client
    setSupported(transcriber.supported());
    let alive = true;
    void transcriber.availability("en-US").then((value) => {
      if (alive) setAvailability(value);
    });
    return () => {
      alive = false;
    };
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
    } catch (error) {
      console.error("Microphone permission was not given", error);
      setNotice("Chưa có quyền dùng micro. Hãy cho phép micro cho trang này rồi bật lại.");
    }
  }

  async function install() {
    setInstalling(true);
    const ok = await transcriber.install?.("en-US");
    setAvailability(ok ? await transcriber.availability("en-US") : "unavailable");
    setInstalling(false);
  }

  return (
    <>
      <div className="section-head"><h2>Chế độ nói</h2></div>
      <p className="section-sub">Trong lúc nghỉ, mic nghe bạn nói câu tiếng Anh và app so với câu đúng. Kết quả chỉ cho biết máy có hiểu bạn không, không phải điểm phát âm. Nên dùng tai nghe để giọng đọc không lọt vào mic. Giọng của bạn không được lưu.</p>
      {availability === "downloadable" && (
        <div className="setting-row">
          <span>Cần gói nhận dạng tiếng Anh để chạy trên máy.</span>
          <button className="btn" disabled={installing} onClick={() => void install()}>{installing ? "Đang cài…" : "Cài gói nhận dạng"}</button>
        </div>
      )}
      {availability !== "checking" && !onDevice && (
        <label className="consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          Tôi đồng ý để trình duyệt gửi âm thanh tới dịch vụ nhận dạng của nhà cung cấp trình duyệt (chưa có chế độ chạy trên máy).
        </label>
      )}
      <div className="setting-row">
        <label htmlFor="speaking-mode">Bật chế độ nói</label>
        <input id="speaking-mode" type="checkbox" checked={speaking !== "off"} disabled={blocked && speaking === "off"} onChange={(event) => void toggle(event.target.checked)} />
      </div>
    </>
  );
}

function VoiceStoreStatus() {
  const [stats, setStats] = useState<{ count: number; bytes: number } | null>(null);
  const { setNotice } = useLessons();

  useEffect(() => {
    let alive = true;
    const refresh = () => voiceStats().then((value) => {
      if (alive) setStats(value);
    }).catch((error: unknown) => console.error("Could not read the voice store", error));
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  async function clear() {
    if (!window.confirm("Xóa mọi câu đã lưu? Lần phát sau sẽ tốn hạn mức để tạo lại.")) return;
    try {
      await clearVoice();
      setStats({ count: 0, bytes: 0 });
      setNotice("Đã xóa bộ nhớ giọng.");
    } catch (error) {
      console.error("Could not clear the voice store", error);
      setNotice("Không xóa được bộ nhớ giọng.");
    }
  }

  return (
    <div className="setting-row">
      <span data-testid="voice-store">{stats ? `Đã lưu ${stats.count} câu · ${megabytes(stats.bytes)} MB` : "Đang đọc bộ nhớ…"}</span>
      <button className="btn danger" disabled={!stats?.count} onClick={() => void clear()}>Xóa bộ nhớ giọng</button>
    </div>
  );
}

function CloudVoiceSettings({ onChange }: { onChange: (config: CloudConfig) => void }) {
  const [config, setConfig] = useState<CloudConfig>({ enabled: false, url: "", key: "", storeClips: true });
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = readCloudConfig();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved settings once on the client
    setConfig(saved);
    onChange(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  function update(next: CloudConfig) {
    setConfig(next);
    writeCloudConfig(next);
    onChange(next);
  }

  async function test() {
    setBusy(true);
    setStatus("");
    const error = await testCloudConnection(config);
    setStatus(error || "Kết nối được. Giọng đám mây sẵn sàng.");
    setBusy(false);
  }

  return (
    <>
      <div className="section-head"><h2>Giọng đám mây (tùy chọn)</h2></div>
      <p className="section-sub">Giọng tiếng Anh tự nhiên hơn, chạy trong tài khoản Cloudflare miễn phí của chính bạn. Khi bật, các câu tiếng Anh được gửi tới Worker của bạn. Tiếng Việt vẫn dùng giọng trình duyệt.</p>
      <p className="section-sub">
        <Link href="/cloud-voice">Xem hướng dẫn cài (macOS)</Link>{" · "}
        <button className="link-btn" onClick={() => window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { query: "cài giọng đám mây" } }))}>Hỏi trợ lý cách cài</button>
      </p>
      <div className="setting-row">
        <label htmlFor="cloud-enabled">Bật giọng đám mây</label>
        <input id="cloud-enabled" type="checkbox" checked={config.enabled} onChange={(event) => update({ ...config, enabled: event.target.checked })} />
      </div>
      <div className="setting-row">
        <label htmlFor="cloud-url">Địa chỉ Worker</label>
        <input id="cloud-url" className="input" inputMode="url" autoComplete="off" placeholder="https://kwankii-cloud-voice.<tên>.workers.dev" value={config.url} onChange={(event) => update({ ...config, url: event.target.value })} />
      </div>
      <div className="setting-row">
        <label htmlFor="cloud-key">App key</label>
        <input id="cloud-key" className="input" type="password" autoComplete="off" value={config.key} onChange={(event) => update({ ...config, key: event.target.value })} />
      </div>
      <div className="setting-row">
        <button className="btn" disabled={busy} onClick={() => void test()}>Thử kết nối</button>
        {status && <span role="status">{status}</span>}
      </div>
      <div className="setting-row">
        <label htmlFor="cloud-store">Lưu câu đã đọc trên máy</label>
        <input id="cloud-store" type="checkbox" checked={config.storeClips} onChange={(event) => update({ ...config, storeClips: event.target.checked })} />
      </div>
      <p className="section-sub">Câu đã đọc được lưu để lần sau phát lại không tốn hạn mức miễn phí. Tối đa 100 MB, câu lâu chưa nghe nhất bị xóa trước.</p>
      <VoiceStoreStatus />
    </>
  );
}

export default function SettingsPage() {
  const { pauseScale, setPauseScale, rate, setRate, speechSupported } = useLessons();
  const [cloudOn, setCloudOn] = useState(false);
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
      {VOICE_LANGS.map((item) => <VoicePicker key={item.lang} {...item} cloudOn={cloudOn} />)}
      <div className="setting-row">
        <span>Tốc độ</span>
        <div className="chips" role="radiogroup" aria-label="Tốc độ đọc">
          {RATES.map((value) => (
            <button key={value} role="radio" aria-checked={rate === value} className="chip" onClick={() => setRate(value)}>{value}x</button>
          ))}
        </div>
      </div>

      <SpeakingSettings />

      <CloudVoiceSettings onChange={(config) => setCloudOn(config.enabled)} />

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

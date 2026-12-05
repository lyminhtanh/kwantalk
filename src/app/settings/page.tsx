"use client";

import Link from "next/link";
import { ChangeEvent, useEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { FeedSource, readFeedLink, readSources, sourceIdFor, writeSources } from "@/lib/feeds";
import { makeCloudLink, readCloudLink } from "@/lib/cloud-link";
import { CloudConfig, ENGINES, fetchCloudHealth, normalizeWorkerUrl, readCloudConfig, readCloudHealth, VoiceInfo, writeCloudConfig, writeCloudHealth } from "@/lib/speech";
import { Availability, TRANSCRIBERS } from "@/lib/transcribe";
import { clearVoice, voiceStats } from "@/lib/voice-cache";
import { GUIDE_EVENT } from "../guide-chat";
import { PracticeSession } from "../practice";
import { applyTheme, readThemePref, ThemePref } from "@/lib/theme";
import { useLessons } from "./../providers";
import { buildBackup, importBackup as readBackup } from "@/lib/backup";
import { mergeImport } from "@/lib/lessons";
import { deleteRemoteSyncData, readFirstSyncSnapshot, readSyncPreferences, SyncPreferences, writeSyncPreferences } from "@/lib/sync";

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

function KeepAwakeSetting() {
  const { keepAwake, setKeepAwake } = useLessons();
  const [supported, setSupported] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability is only known on the client
    setSupported("wakeLock" in navigator);
  }, []);
  return (
    <>
      <div className="setting-row">
        <label htmlFor="keep-awake">Giữ màn hình sáng khi đang học</label>
        <input id="keep-awake" type="checkbox" checked={keepAwake} disabled={!supported} onChange={(event) => setKeepAwake(event.target.checked)} />
      </div>
      <p className="section-sub">{supported ? "Áp dụng khi phát bài, ôn tập hoặc ghi âm. Tốn thêm pin, tắt đi nếu bạn thấy hao." : "Trình duyệt này không hỗ trợ giữ màn hình sáng."}</p>
    </>
  );
}

function FeedSettings() {
  const [sources, setSources] = useState<FeedSource[]>([]);
  const { setNotice } = useLessons();

  useEffect(() => {
    let current = readSources();
    // A link from the feed owner carries the address and token in the fragment. Ask, save, then erase it.
    if (window.location.hash.startsWith("#feed=")) {
      const link = readFeedLink(window.location.hash);
      window.history.replaceState(null, "", window.location.pathname);
      if (link && window.confirm(`Thêm nguồn bài học từ ${new URL(link.url).host}?`)) {
        const id = sourceIdFor(link.url);
        current = [...current.filter((source) => source.id !== id), { id, name: "JP Tutor", url: link.url, token: link.token, items: [] }];
        writeSources(current);
        setNotice("Đã thêm nguồn bài học. Mở Thêm bài, mục Cách khác, để chọn bài.");
      } else if (!link) {
        setNotice("Link nguồn bài học không hợp lệ.");
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feed sources live in the browser and are read once on the client
    setSources(current);
  }, [setNotice]);

  if (!sources.length) return null;
  return (
    <>
      <div className="section-head"><h2>Nguồn bài học</h2></div>
      {sources.map((source) => (
        <div className="setting-row" key={source.id} data-testid="feed-setting">
          <span>{source.name} · {new URL(source.url).host}</span>
          <button className="btn danger" onClick={() => {
            if (!window.confirm("Xóa nguồn này? Các bài đã thêm vào thư viện vẫn giữ nguyên.")) return;
            const next = sources.filter((value) => value.id !== source.id);
            writeSources(next);
            setSources(next);
          }}>Xóa nguồn</button>
        </div>
      ))}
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

function CloudflareSettings({ onChange }: { onChange: (config: CloudConfig) => void }) {
  const [config, setConfig] = useState<CloudConfig>({ enabled: false, url: "", key: "", storeClips: true });
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [features, setFeatures] = useState<string[] | null>(null);

  const [qr, setQr] = useState("");

  useEffect(() => {
    let alive = true;
    let saved = readCloudConfig();
    // A link from another device's QR code carries the Worker in the fragment. Ask, save, then erase it.
    const link = readCloudLink(window.location.hash);
    if (window.location.hash.startsWith("#cloud=")) {
      window.history.replaceState(null, "", window.location.pathname);
      if (link && window.confirm(`Dùng giọng đám mây từ ${link.url} trên máy này?`)) {
        saved = { ...saved, enabled: true, url: link.url, key: link.key };
        writeCloudConfig(saved);
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved settings once on the client
    setConfig(saved);
    onChange(saved);
    const known = readCloudHealth();
    if (known) {
      setFeatures(known.features);
    } else if (normalizeWorkerUrl(saved.url) && saved.key) {
      void fetchCloudHealth(saved).then((result) => {
        if (!alive || typeof result === "string") return;
        writeCloudHealth(saved.url, result.features);
        setFeatures(result.features);
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  useEffect(() => {
    if (!qr) return;
    const timer = window.setTimeout(() => setQr(""), 60_000);
    return () => window.clearTimeout(timer);
  }, [qr]);

  function showQr() {
    const url = normalizeWorkerUrl(config.url);
    if (!url || !config.key) return setStatus("Nhập địa chỉ Worker và app key trước.");
    setQr(renderSVG(makeCloudLink(window.location.origin, url, config.key), { pixelSize: 6, whiteColor: "#ffffff", blackColor: "#000000" }));
  }

  function update(next: CloudConfig) {
    if (normalizeWorkerUrl(next.url) !== normalizeWorkerUrl(config.url)) setFeatures(null);
    setConfig(next);
    writeCloudConfig(next);
    onChange(next);
  }

  async function test() {
    setBusy(true);
    setStatus("");
    const result = await fetchCloudHealth(config);
    if (typeof result === "string") {
      setStatus(result);
    } else {
      writeCloudHealth(config.url, result.features);
      setFeatures(result.features);
      setStatus("Kết nối được.");
    }
    setBusy(false);
  }

  const canConnect = Boolean(normalizeWorkerUrl(config.url) && config.key);
  const voiceMissing = features !== null && !features.includes("tts");

  return (
    <>
      <div className="section-head"><h2>Cloudflare của bạn</h2></div>
      <p className="section-sub">Một Worker trong tài khoản Cloudflare miễn phí của chính bạn, dùng chung cho giọng đám mây và đồng bộ thiết bị. Mỗi tính năng chỉ chạy khi Worker có phần đó. Bấm Thử kết nối để kiểm tra cả hai.</p>
      <p className="section-sub">
        <Link href="/cloud-voice">Xem hướng dẫn cài (macOS)</Link>{" · "}
        <button className="link-btn" onClick={() => window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { query: "cài giọng đám mây" } }))}>Hỏi trợ lý cách cài</button>
      </p>
      {!canConnect && <p className="hint">Nhập địa chỉ Worker và app key ở trên để bật giọng đám mây và đồng bộ thiết bị.</p>}
      <h3>Giọng đám mây</h3>
      <p className="section-sub">Giọng tiếng Anh tự nhiên hơn, chạy trong tài khoản Cloudflare miễn phí của chính bạn. Khi bật, các câu tiếng Anh được gửi tới Worker của bạn để đọc. Tiếng Việt vẫn dùng giọng trình duyệt. Bật giọng đám mây cũng mở nút “Nhờ AI kiểm tra” ở màn Thêm bài, và khi bạn dùng nút đó, cả phần bạn dán (kể cả tiếng Việt) được gửi tới Worker của bạn.</p>
      <div className="setting-row">
        <label htmlFor="cloud-enabled">Bật giọng đám mây</label>
        <input id="cloud-enabled" type="checkbox" checked={config.enabled} disabled={!canConnect || voiceMissing} onChange={(event) => update({ ...config, enabled: event.target.checked })} />
      </div>
      {voiceMissing && <p className="hint">Worker chưa có giọng đám mây. Hãy chạy lại script cài đặt rồi bấm Thử kết nối. App đang dùng giọng trình duyệt.</p>}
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
      {features && (
        <>
          <p className="section-sub">Giọng đám mây: {features.includes("tts") ? "sẵn sàng trên Worker." : "chưa có trên Worker. Hãy chạy lại script cài đặt."}</p>
          <p className="section-sub">Đồng bộ thiết bị: {features.includes("sync") ? "sẵn sàng trên Worker." : "chưa có trên Worker. Hãy chạy lại script cài đặt."}</p>
        </>
      )}
      <div className="setting-row">
        {qr
          ? <button className="btn" onClick={() => setQr("")}>Ẩn mã QR</button>
          : <button className="btn" onClick={showQr}>Chuyển sang điện thoại bằng mã QR</button>}
      </div>
      {qr && (
        <div className="qr-box" data-testid="cloud-qr">
          <div className="qr-image" role="img" aria-label="Mã QR chứa địa chỉ Worker và app key" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="hint">Quét bằng camera điện thoại để mở Kwankii với giọng đám mây của bạn. Mã chứa app key, đừng để người khác chụp. Mã tự ẩn sau 60 giây.</p>
        </div>
      )}
      <div className="setting-row">
        <label htmlFor="cloud-store">Lưu câu đã đọc trên máy</label>
        <input id="cloud-store" type="checkbox" checked={config.storeClips} onChange={(event) => update({ ...config, storeClips: event.target.checked })} />
      </div>
      <p className="section-sub">Câu đã đọc được lưu để lần sau phát lại không tốn hạn mức miễn phí. Tối đa 100 MB, câu lâu chưa nghe nhất bị xóa trước.</p>
      <VoiceStoreStatus />

      <SyncSettings config={config} features={features} />
    </>
  );
}

function SyncSettings({ config, features }: { config: CloudConfig; features: string[] | null }) {
  const { setStore, setNotice, syncNow, syncStatus } = useLessons();
  const [prefs, setPrefs] = useState<SyncPreferences>({ enabled: false, audioEnabled: false });
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [busy, setBusy] = useState(false);
  const canSync = Boolean(normalizeWorkerUrl(config.url) && config.key);
  const syncMissing = features !== null && !features.includes("sync");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser preferences are read once on the client
    setPrefs(readSyncPreferences());
    void readFirstSyncSnapshot().then((snapshot) => setHasSnapshot(Boolean(snapshot)))
      .catch((error: unknown) => console.error("Could not read the first-sync snapshot", error));
  }, []);

  useEffect(() => {
    if (syncStatus.state !== "success") return;
    void readFirstSyncSnapshot().then((snapshot) => setHasSnapshot(Boolean(snapshot)))
      .catch((error: unknown) => console.error("Could not refresh the first-sync snapshot", error));
  }, [syncStatus.state]);

  function update(next: SyncPreferences) {
    setPrefs(next);
    writeSyncPreferences(next);
  }

  async function restoreSnapshot() {
    const snapshot = await readFirstSyncSnapshot();
    if (!snapshot) {
      setHasSnapshot(false);
      setNotice("Bản sao trước lần đồng bộ đầu tiên đã hết hạn hoặc không còn trên máy.");
      return;
    }
    if (!window.confirm("Khôi phục bản sao sẽ thêm các bài cũ vào thư viện hiện tại, không xóa bài nào. Tiếp tục?")) return;
    setStore((current) => mergeImport(current, snapshot));
    setNotice("Đã thêm các bài trong bản sao vào thư viện.");
  }

  async function deleteCloudCopy() {
    if (!window.confirm("Xóa mọi bài học, tiến độ và âm thanh đồng bộ trên Worker? Hãy tắt đồng bộ trên mọi thiết bị khác trước; chúng có thể tải dữ liệu lên lại. Đồng bộ trên thiết bị này cũng sẽ tắt.")) return;
    setBusy(true);
    try {
      await deleteRemoteSyncData();
      update({ enabled: false, audioEnabled: false });
      setNotice("Đã xóa dữ liệu đồng bộ trên Worker và tắt đồng bộ trên thiết bị này.");
    } catch (error) {
      console.error("Could not delete cloud sync data", error);
      setNotice(error instanceof Error ? `Không xóa được dữ liệu đồng bộ: ${error.message}` : "Không xóa được dữ liệu đồng bộ.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h3>Đồng bộ thiết bị</h3>
      <p className="section-sub">Dùng Worker Cloudflare của bạn để đồng bộ bài học và tiến độ giữa các thiết bị. Trình duyệt vẫn là bản làm việc chính; dữ liệu trên Worker không được mã hóa và người có app key có thể đọc. Trước lần đầu, ứng dụng lưu bản sao trên thiết bị này trong 7 ngày.</p>
      {syncMissing && <p className="hint">Worker chưa có đồng bộ thiết bị. Hãy chạy lại script cài đặt rồi bấm Thử kết nối.</p>}
      <div className="setting-row">
        <label htmlFor="sync-enabled">Bật đồng bộ bài học và tiến độ</label>
        <input id="sync-enabled" type="checkbox" checked={prefs.enabled} disabled={!canSync || syncMissing || busy} onChange={(event) => update({ ...prefs, enabled: event.target.checked, audioEnabled: event.target.checked && prefs.audioEnabled })} />
      </div>
      <div className="setting-row">
        <label htmlFor="sync-audio">Đồng bộ bản ghi và câu giọng đám mây</label>
        <input id="sync-audio" type="checkbox" checked={prefs.audioEnabled} disabled={!prefs.enabled || busy} onChange={(event) => update({ ...prefs, audioEnabled: event.target.checked })} />
      </div>
      <p className="section-sub">Âm thanh được tải khi mở bài hoặc phát câu; giới hạn lưu trên Worker là 600 MB. Tệp ghi âm riêng tư, câu giọng được chia sẻ theo nội dung.</p>
      <div className="setting-row">
        <span role="status">{syncStatus.message || (prefs.enabled ? "Đồng bộ đang chờ." : "Đồng bộ đang tắt.")}</span>
        <button className="btn" disabled={!prefs.enabled || busy || syncStatus.state === "syncing"} onClick={() => void syncNow()}>Đồng bộ ngay</button>
      </div>
      {hasSnapshot && <div className="setting-row">
        <span>Bản sao trước lần đồng bộ đầu tiên còn trên thiết bị này.</span>
        <button className="btn" disabled={busy} onClick={() => void restoreSnapshot()}>Khôi phục bản sao</button>
      </div>}
      <div className="setting-row">
        <button className="btn danger" disabled={!canSync || busy} onClick={() => void deleteCloudCopy()}>Xóa dữ liệu đồng bộ trên Worker</button>
      </div>
    </>
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function BackupSettings() {
  const { store, setStore, setNotice, voices, setVoice } = useLessons();
  const importRef = useRef<HTMLInputElement>(null);
  const [withRecordings, setWithRecordings] = useState(false);
  const [withVoice, setWithVoice] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function exportBackup() {
    setExporting(true);
    try {
      const { blob, filename } = await buildBackup(store, { recordings: withRecordings, voice: withVoice, voices });
      downloadBlob(blob, filename);
    } catch (error) {
      console.error("Could not build the backup", error);
      setNotice("Không tạo được file sao lưu.");
    } finally {
      setExporting(false);
    }
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const { store: merged, summary } = await readBackup(file, store);
      setStore(() => merged);
      // Take the other device's voice choice only where this device has none.
      for (const [lang, voiceId] of Object.entries(summary.voices)) if (!voices[lang]) setVoice(lang, voiceId);
      const audio = summary.recordings || summary.voice ? ` Kèm ${summary.recordings} bản ghi và ${summary.voice} câu giọng đám mây.` : "";
      const skipped = summary.skippedRecordings ? ` Bỏ ${summary.skippedRecordings} bản ghi vì bộ nhớ âm thanh đã đầy.` : "";
      setNotice(`Đã nhập ${summary.lessons} bài. Bài trùng tên hoặc ID được giữ riêng.${audio}${skipped}`);
    } catch (error) {
      console.error("Could not import lesson backup", error);
      setNotice("File sao lưu không hợp lệ. Không có bài nào được nhập.");
    } finally {
      event.target.value = "";
    }
  }

  return (
    <>
      <div className="section-head"><h2>Sao lưu</h2></div>
      <div className="card-actions">
        <button type="button" className="btn" onClick={() => importRef.current?.click()}>Nhập bản sao lưu</button>
        <button type="button" className="btn" disabled={!store.lessons.length || exporting} onClick={() => void exportBackup()}>Xuất bài và tiến độ</button>
        <input ref={importRef} data-testid="import-file" className="visually-hidden" type="file" accept="application/json,.json,application/zip,.zip" onChange={importBackup} />
      </div>
      <div className="backup-options">
        <label><input type="checkbox" checked={withRecordings} onChange={(event) => setWithRecordings(event.target.checked)} /> Kèm bản ghi âm của các bài</label>
        <label><input type="checkbox" checked={withVoice} onChange={(event) => setWithVoice(event.target.checked)} /> Kèm giọng đám mây đã lưu</label>
        <p className="hint">{withRecordings || withVoice ? "File sẽ là .zip và có thể rất nặng. Bản ghi có thể có bản quyền, chỉ dùng để sao lưu cho chính bạn." : "Chỉ xuất chữ và tiến độ (.json). Chọn ô trên để kèm âm thanh (.zip)."} Nhập được cả .json lẫn .zip.</p>
      </div>
    </>
  );
}

export default function SettingsPage() {
  const { speechSupported, stopPlayback } = useLessons();
  const [practiceOpen, setPracticeOpen] = useState(false);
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
      <p className="section-sub">Cài như ứng dụng: trên Chrome Android, menu ⋮ → “Cài đặt ứng dụng”. Trên iPhone: Chia sẻ → “Thêm vào Màn hình chính”.</p>

      <div className="section-head"><h2>Giọng đọc</h2></div>
      {VOICE_LANGS.map((item) => <VoicePicker key={item.lang} {...item} cloudOn={cloudOn} />)}
      <p className="section-sub">Khoảng nói và tốc độ đổi ngay trên màn phát.</p>

      <BackupSettings />

      <details className="advanced">
        <summary>Nâng cao</summary>

        <SpeakingSettings />

        <FeedSettings />

        <CloudflareSettings onChange={(config) => setCloudOn(config.enabled)} />

        <div className="section-head"><h2>Màn hình</h2></div>
        <KeepAwakeSetting />

        <div className="section-head"><h2>Ôn tập hôm nay</h2></div>
        <p className="section-sub">Phiên ôn theo lịch cũ: tối đa 10 câu đến hạn, câu khó và câu nói chưa đúng.</p>
        <div className="setting-row">
          <button type="button" className="btn" onClick={() => { stopPlayback(); setPracticeOpen(true); }}>Bắt đầu ôn tập</button>
        </div>
        {practiceOpen && <PracticeSession onClose={() => setPracticeOpen(false)} />}

      </details>

      <p className="limits-note" data-testid="limits-note">
        Giọng đọc và dịch trong trình duyệt phụ thuộc thiết bị: cần trình duyệt có đọc giọng nói; Translator API chỉ có trên một số trình duyệt và cần HTTPS hoặc localhost. Trình duyệt thường dừng giọng khi khóa màn hình.
        {!speechSupported && " Trình duyệt này không hỗ trợ đọc giọng nói."}
      </p>
      <p className="limits-note">Bài và tiến độ chỉ lưu trong trình duyệt này. Hãy xuất file sao lưu nếu đổi máy hoặc xóa dữ liệu trình duyệt.</p>
    </>
  );
}

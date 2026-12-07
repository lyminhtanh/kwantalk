"use client";

import { useEffect, useRef, useState } from "react";
import { captureMicrophoneAudio, captureTabAudio, FileSource, MAX_RECORDING_MS, recordTrack, trackFromFile } from "@/lib/capture";
import { toTimedSentences, TimedSentence } from "@/lib/sentences";
import { useKeepAwake } from "../use-keep-awake";
import { Availability, Segment, TRANSCRIBERS, TranscribeSession } from "@/lib/transcribe";

export type RecordingResult = { sentences: TimedSentence[]; blob: Blob; durationMs: number; title: string };

const LANG = "en-US";
const transcriber = TRANSCRIBERS[0];
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

const ERRORS: Record<string, string> = {
  unsupported: "Trình duyệt này không ghi âm được tab. Hãy dùng Chrome trên máy tính, hoặc tải file âm thanh lên.",
  "no-audio": "Chưa có âm thanh. Khi chọn tab, hãy bật “Chia sẻ âm thanh tab”.",
  "bad-file": "Không đọc được file âm thanh này.",
  "microphone-unsupported": "Trình duyệt này không dùng được micro. Hãy tải file âm thanh lên, hoặc đổi trình duyệt.",
  "no-microphone": "Không tìm thấy micro trên máy này. Hãy cắm micro hoặc tải file âm thanh lên.",
  "microphone-denied": "Bạn chưa cho phép micro cho trang này. Hãy cho phép micro trong trình duyệt rồi thử lại.",
  NotAllowedError: "Bạn đã hủy chọn tab hoặc trình duyệt không cho phép.",
  "not-allowed": "Trình duyệt không cho phép nhận dạng giọng nói.",
  "language-not-supported": "Trình duyệt chưa hỗ trợ nhận dạng tiếng Anh ở chế độ này.",
  network: "Không kết nối được dịch vụ nhận dạng. Thử lại hoặc cài gói nhận dạng trên máy.",
};

export function RecordingPanel({ onResult }: { onResult: (result: RecordingResult) => void }) {
  const [availability, setAvailability] = useState<Availability | "checking">("checking");
  const [networkOk, setNetworkOk] = useState(false);
  const [running, setRunning] = useState(false);
  useKeepAwake(running);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState<string[]>([]);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [installing, setInstalling] = useState(false);
  const segments = useRef<Segment[]>([]);
  const stopRef = useRef<(() => Promise<void>) | null>(null);
  const supported = transcriber.supported();

  useEffect(() => {
    let alive = true;
    void transcriber.availability(LANG).then((value) => {
      if (alive) setAvailability(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => () => void stopRef.current?.(), []);

  const needsConsent = availability !== "available";
  const blocked = !supported || (needsConsent && !networkOk);

  async function install() {
    setInstalling(true);
    const ok = await transcriber.install?.(LANG);
    setAvailability(ok ? await transcriber.availability(LANG) : "unavailable");
    setInstalling(false);
  }

  async function begin(source: "tab" | "microphone" | "file", file?: File) {
    setError("");
    segments.current = [];
    setLive([]);
    setInterim("");
    setElapsed(0);
    let fileSource: FileSource | undefined;
    try {
      const track = source === "tab"
        ? await captureTabAudio()
        : source === "microphone"
          ? await captureMicrophoneAudio()
          : (fileSource = await trackFromFile(file as File)).track;
      const recorder = source === "file" ? undefined : recordTrack(track);
      const startedAt = performance.now();
      const failures: string[] = [];
      const session: TranscribeSession = transcriber.start(track, {
        lang: LANG,
        allowNetwork: availability !== "available" && networkOk,
        onSegment: (segment) => {
          segments.current.push(segment);
          setLive((current) => [...current, segment.text]);
        },
        onInterim: setInterim,
        onError: (code) => failures.push(code),
      });
      const timer = window.setInterval(() => setElapsed(performance.now() - startedAt), 250);
      let finished = false;
      const finish = async () => {
        if (finished) return;
        finished = true;
        window.clearInterval(timer);
        const totalMs = Math.round(performance.now() - startedAt);
        await session.stop();
        track.stop();
        fileSource?.stop();
        const blob = recorder ? await recorder.stop() : (file as File);
        stopRef.current = null;
        setRunning(false);
        setInterim("");
        const sentences = toTimedSentences(segments.current, fileSource?.durationMs || totalMs);
        if (failures.length) setError(ERRORS[failures[0]] ?? `Nhận dạng bị lỗi (${failures[0]}).`);
        if (!sentences.length) {
          setError((current) => current || "Không nhận ra câu nào. Kiểm tra âm lượng và thử lại, hoặc gõ câu tay.");
          return;
        }
        const date = new Date().toLocaleDateString("vi-VN");
        onResult({ sentences, blob, durationMs: fileSource?.durationMs || totalMs, title: file ? file.name.replace(/\.[^.]+$/, "") : source === "microphone" ? `Ghi âm micro ${date}` : `Ghi âm ${date}` });
      };
      stopRef.current = finish;
      setRunning(true);
      if (source !== "file") window.setTimeout(() => void finish(), MAX_RECORDING_MS);
      track.addEventListener("ended", () => void finish());
      void fileSource?.ended.then(() => finish());
    } catch (cause) {
      fileSource?.stop();
      const name = cause instanceof Error ? cause.name : "";
      const code = name === "NotAllowedError" ? "NotAllowedError" : name === "NotFoundError" || name === "OverconstrainedError" ? "no-microphone" : cause instanceof Error ? cause.message : "unknown";
      console.error("Could not start recording", cause);
      setError(code === "NotAllowedError" && source === "microphone" ? ERRORS["microphone-denied"] : ERRORS[code] ?? "Không bắt đầu được. Thử lại hoặc dùng file âm thanh.");
    }
  }

  if (!supported) return null;

  return (
    <section className="card" aria-label="Ghi âm hoặc tải file âm thanh">
      <h3>Tạo bài từ âm thanh</h3>
      <p className="hint">Mở video trong một tab Chrome khác, bấm “Ghi âm từ tab”, chọn tab đó và bật “Chia sẻ âm thanh tab”. Hoặc phát video bằng loa của một máy khác, để máy này gần loa trong phòng yên, không đeo tai nghe rồi bấm “Ghi âm bằng micro”. Chữ hiện ra khi âm thanh phát. Tối đa 10 phút. Chỉ dùng để học cá nhân, hãy tôn trọng bản quyền video.</p>

      {supported && availability === "downloadable" && (
        <div className="setting-row">
          <span>Cần gói nhận dạng tiếng Anh để chạy trên máy.</span>
          <button className="btn" disabled={installing} onClick={() => void install()}>{installing ? "Đang cài…" : "Cài gói nhận dạng"}</button>
        </div>
      )}
      {supported && needsConsent && availability !== "checking" && (
        <label className="consent">
          <input type="checkbox" checked={networkOk} onChange={(event) => setNetworkOk(event.target.checked)} />
          Tôi đồng ý để trình duyệt gửi âm thanh tới dịch vụ nhận dạng của nhà cung cấp trình duyệt (chưa có chế độ chạy trên máy).
        </label>
      )}

      <div className="card-actions">
        {running
          ? <button className="btn danger" onClick={() => void stopRef.current?.()}>Dừng ({clock(elapsed)})</button>
          : (
            <>
              <button className="btn primary" disabled={blocked} onClick={() => void begin("tab")}>Ghi âm từ tab</button>
              <button className="btn" disabled={blocked} onClick={() => void begin("microphone")}>Ghi âm bằng micro</button>
              <label className={`btn${blocked ? " disabled" : ""}`}>
                Tải file âm thanh
                <input
                  className="visually-hidden"
                  data-testid="audio-file"
                  type="file"
                  accept="audio/*"
                  disabled={blocked}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void begin("file", file);
                  }}
                />
              </label>
            </>
          )}
      </div>

      {error && <div className="error-box" role="alert"><p>{error}</p></div>}
      {(running || live.length > 0) && (
        <div className="live" aria-live="polite" data-testid="live-text">
          {live.map((text, index) => <p key={index}>{text}</p>)}
          {interim && <p className="muted">{interim}</p>}
        </div>
      )}
    </section>
  );
}

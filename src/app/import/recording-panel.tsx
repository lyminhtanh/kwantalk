"use client";

import { useEffect, useRef, useState } from "react";
import { createBrowserTranslator, installTranslatorPack, TranslatorAvailability, TranslatorInstance, translatorAvailability } from "@/lib/browser-translate";
import { captureMicrophoneAudio, captureTabAudio, FileSource, MAX_RECORDING_MS, recordTrack, sanitizeDurationMs, trackFromFile } from "@/lib/capture";
import { langLabel, ttsLang, type LangPair } from "@/lib/lessons";
import { t, tx, type UiLang } from "@/lib/i18n";
import { liveDisplayPieces, toTimedSentences, TimedSentence } from "@/lib/sentences";
import { GuidedTabAudioSession } from "@/lib/guided-tab-audio";
import { useLessons } from "../providers";
import { useKeepAwake } from "../use-keep-awake";
import { Availability, Segment, TRANSCRIBERS, TranscribeSession } from "@/lib/transcribe";

export type RecordingResult = { sentences: TimedSentence[]; blob: Blob; durationMs: number; title: string };

const transcriber = TRANSCRIBERS[0];

type LiveEntry = { text: string; translation?: string; pending: boolean };
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

type RecognitionKey =
  | "notice.recognition.unsupported" | "notice.recognition.no-audio" | "notice.recognition.bad-file"
  | "notice.recognition.microphone-unsupported" | "notice.recognition.no-microphone" | "notice.recognition.microphone-denied"
  | "notice.recognition.NotAllowedError" | "notice.recognition.not-allowed" | "notice.recognition.language-not-supported"
  | "notice.recognition.network";

const RECOGNITION_KEYS: Record<string, RecognitionKey> = {
  unsupported: "notice.recognition.unsupported", "no-audio": "notice.recognition.no-audio", "bad-file": "notice.recognition.bad-file",
  "microphone-unsupported": "notice.recognition.microphone-unsupported", "no-microphone": "notice.recognition.no-microphone",
  "microphone-denied": "notice.recognition.microphone-denied", NotAllowedError: "notice.recognition.NotAllowedError",
  "not-allowed": "notice.recognition.not-allowed", "language-not-supported": "notice.recognition.language-not-supported", network: "notice.recognition.network",
};


/** Codes added for ADR 0142; strings live here (route-local) instead of i18n.ts so they stay out of the home chunk (perf gate, ADR 0046). */
const RECOGNITION_LOCAL: Record<string, Record<UiLang, string>> = {
  "audio-capture": {
    vi: "Không ghi được âm thanh từ micro/thiết bị phát. Hãy kiểm tra micro và thiết bị âm thanh, rồi thử ghi âm lại; hoặc quay lại màn Thêm bài và tải file âm thanh lên.",
    en: "Could not capture audio from the microphone/playback device. Check your microphone and audio device, then record again; or go back to the Add lesson screen and upload an audio file.",
  },
  "on-device-unavailable": {
    vi: "Máy này chưa có gói nhận dạng ngôn ngữ để chạy trên máy. Hãy tick đồng ý dùng dịch vụ trực tuyến ở trên rồi ghi âm lại, cài gói nhận dạng, hoặc quay lại màn Thêm bài và tải file âm thanh lên.",
    en: "This device has no on-device recognition pack for this language. Tick the consent box above to use the online service and record again, install the recognition pack, or go back to the Add lesson screen and upload an audio file.",
  },
  "tab-crash": {
    vi: "Không mở được mục này trên thiết bị/trình duyệt hiện tại. Hãy thử lại, hoặc dùng trình duyệt khác.",
    en: "Could not open this section on this device/browser. Try again, or use another browser.",
  },
  "service-not-allowed": {
    vi: "Trình duyệt không cho phép dịch vụ nhận dạng giọng nói. Hãy cho phép micro trong trình duyệt, rồi thử ghi âm lại; hoặc quay lại màn Thêm bài và tải file âm thanh lên.",
    en: "The browser does not allow the speech recognition service. Allow the microphone in your browser, then try recording again; or go back to the Add lesson screen and upload an audio file.",
  },
};

/** Plain-language recognition/recording error for a raw failure code (ADR 0072); the raw code stays in the console only. */
function recognitionError(lang: UiLang, code: string) {
  return RECOGNITION_LOCAL[code]?.[lang] ?? t(lang, RECOGNITION_KEYS[code] ?? "notice.recognition.generic");
}

/** `only` narrows the panel to one source tab on /import; omitted shows every source. */
export function RecordingPanel({ onResult, pair, only, preferredSource, uiLang = "vi" }: { onResult: (result: RecordingResult) => void; pair: LangPair; only?: "record" | "file"; preferredSource?: "tab" | "microphone"; uiLang?: UiLang }) {
  const recognitionLang = ttsLang(pair.practice);
  const pairKey = `${pair.practice}|${pair.meaning}`;
  const [availabilityState, setAvailabilityState] = useState<{ lang: string; value: Availability | "checking" }>({ lang: "", value: "checking" });
  const availability = availabilityState.lang === recognitionLang ? availabilityState.value : "checking";
  const [translateState, setTranslateState] = useState<{ key: string; value: TranslatorAvailability | "checking" }>({ key: "", value: "checking" });
  const translateAvailability = translateState.key === pairKey ? translateState.value : "checking";
  const [networkOk, setNetworkOk] = useState(false);
  const [running, setRunning] = useState(false);
  useKeepAwake(running);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState<LiveEntry[]>([]);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [installing, setInstalling] = useState(false);
  const [installingTranslate, setInstallingTranslate] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [translateProgress, setTranslateProgress] = useState("");
  const segments = useRef<Segment[]>([]);
  const translations = useRef<(string | undefined)[]>([]);
  const translationQueue = useRef<Promise<void>>(Promise.resolve());
  const stopRef = useRef<(() => Promise<void>) | null>(null);
  const { stopPlayback } = useLessons();
  const supported = (() => { try { return transcriber.supported(); } catch { return false; } })();

  // ADR 0156 (corrected): opening a tab must never start media capture
  // (getUserMedia/MediaRecorder/file decode) — those run only from begin().
  // Availability *queries* are probed after first paint (idle), guarded so a
  // slow/hanging probe can never wedge the tab: while unknown, the consent
  // checkbox is shown and ticking it enables capture (network path).
  useEffect(() => {
    let alive = true;
    const run = () => {
      if (!alive) return;
      void transcriber.availability(recognitionLang).then((value) => {
        if (alive) setAvailabilityState({ lang: recognitionLang, value });
      }).catch(() => { if (alive) setAvailabilityState({ lang: recognitionLang, value: "unavailable" }); });
      void translatorAvailability(pair.practice, pair.meaning).then((value) => {
        if (alive) setTranslateState({ key: pairKey, value });
      }).catch(() => { if (alive) setTranslateState({ key: pairKey, value: "unsupported" }); });
    };
    // A short timer (not requestIdleCallback, which headless Chromium may starve) keeps the probe off the tab-open paint path.
    const handle = window.setTimeout(run, 50);
    return () => { alive = false; window.clearTimeout(handle); };
  }, [recognitionLang, pair.practice, pair.meaning, pairKey]);

  useEffect(() => () => void stopRef.current?.(), []);

  const needsConsent = availability !== "available";
  const blocked = !supported || (needsConsent && !networkOk);

  async function install() {
    setInstalling(true);
    const ok = await transcriber.install?.(recognitionLang);
    setAvailabilityState({ lang: recognitionLang, value: ok ? await transcriber.availability(recognitionLang) : "unavailable" });
    setInstalling(false);
  }

  async function installTranslate() {
    setInstallingTranslate(true);
    setTranslateProgress("");
    const ok = await installTranslatorPack(pair.practice, pair.meaning, (loaded, total) => {
      if (total) setTranslateProgress(` ${Math.round((loaded / total) * 100)}%`);
    });
    setTranslateState({ key: pairKey, value: ok ? "available" : await translatorAvailability(pair.practice, pair.meaning) });
    setTranslateProgress("");
    setInstallingTranslate(false);
  }

  async function begin(source: "tab" | "microphone" | "file", file?: File) {
    setError("");
    try {
      const [av, tv] = await Promise.all([
        transcriber.availability(recognitionLang).catch(() => "unavailable" as Availability),
        translatorAvailability(pair.practice, pair.meaning).catch(() => "unsupported" as TranslatorAvailability),
      ]);
      setAvailabilityState({ lang: recognitionLang, value: av });
      setTranslateState({ key: pairKey, value: tv });
    } catch {
      setError(t(uiLang, "notice.recognition.startFail"));
      return;
    }
    segments.current = [];
    translations.current = [];
    translationQueue.current = Promise.resolve();
    setLive([]);
    setInterim("");
    setElapsed(0);
    let fileSource: FileSource | undefined;
    let translator: TranslatorInstance | null = null;
    try {
      const track = source === "tab"
        ? await captureTabAudio()
        : source === "microphone"
          ? await captureMicrophoneAudio()
          : (fileSource = await trackFromFile(file as File)).track;
      // ADR 0070 + ADR 0095: recording a tab/microphone must not capture the app's own
      // playback (mini-player TTS bleeding into the mic), so stop it — but only after
      // capture succeeded. Stopping first would lose the learner's place when permission
      // is refused, the share picker is cancelled, or no device/track exists.
      // File uploads keep playing — the user chose a file, not a live capture.
      if (source !== "file") stopPlayback();
      const recorder = source === "file" ? undefined : recordTrack(track);
      // Live translation only when the pair's pack is already on the device; recording never waits on a download.
      try {
        if ((await translatorAvailability(pair.practice, pair.meaning)) === "available") {
          translator = await createBrowserTranslator(pair.practice, pair.meaning);
        }
      } catch {
        translator = null;
      }
      const liveTranslator = translator;
      // ADR 0144: ONE origin for recorder, elapsed clock and segment atMs — the
      // moment recording/playback actually started. Setup awaits above (translator
      // lookup/creation, recognition availability) must not shift sentence clocks.
      const startedAt = fileSource?.startedAt ?? recorder?.startedAt ?? performance.now();
      const failures: string[] = [];
      const session: TranscribeSession = transcriber.start(track, {
        lang: recognitionLang,
        allowNetwork: availability !== "available" && networkOk,
        // Tab/file tracks must be heard by the default microphone (standard start() ignores a track argument).
        playbackTrack: source !== "microphone",
        startedAt,
        onSegment: (segment) => {
          segments.current.push(segment);
          const index = segments.current.length - 1;
          translations.current[index] = undefined;
          setLive((current) => [...current, { text: segment.text, pending: Boolean(liveTranslator) }]);
          if (liveTranslator) {
            const settle = (entry: LiveEntry): LiveEntry => ({ ...entry, pending: false });
            translationQueue.current = translationQueue.current.then(async () => {
              try {
                const translated = await liveTranslator.translate(segment.text);
                translations.current[index] = translated;
                setLive((current) => current.map((entry, position) => (position === index ? { ...entry, translation: translated, pending: false } : entry)));
              } catch {
                setLive((current) => current.map((entry, position) => (position === index ? settle(entry) : entry)));
              }
            });
          }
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
        await session.stop();
        // Wait for queued live translations so they carry into the draft instead of being lost at stop.
        let chain: Promise<void>;
        do {
          chain = translationQueue.current;
          await chain;
        } while (chain !== translationQueue.current);
        track.stop();
        fileSource?.stop();
        const blob = recorder ? await recorder.stop() : (file as File);
        stopRef.current = null;
        setRunning(false);
        setInterim("");
        const elapsedMs = Math.round(performance.now() - startedAt);
        const measuredDurationMs = sanitizeDurationMs(fileSource?.durationMs, elapsedMs) || elapsedMs;
        const sentences = toTimedSentences(segments.current, measuredDurationMs, translations.current);
        if (liveTranslator) {
          // A segment split into several sentences gets each piece translated on its own.
          await Promise.all(sentences.map(async (sentence) => {
            if (sentence.translation) return;
            try {
              sentence.translation = await liveTranslator.translate(sentence.text);
            } catch {
              // Keep the sentence English-only; the preview can still translate it later.
            }
          }));
          liveTranslator.destroy?.();
        }
        if (failures.length) {
          console.error("Speech recognition failed while recording", failures[0]);
          setError(recognitionError(uiLang, failures[0]));
        }
        if (!sentences.length) {
          setError((current) => current || t(uiLang, "notice.recognition.noSentences"));
          return;
        }
        const date = new Date().toLocaleDateString("vi-VN");
        onResult({ sentences, blob, durationMs: measuredDurationMs, title: file ? file.name.replace(/\.[^.]+$/, "") : source === "microphone" ? `Ghi âm micro ${date}` : `Ghi âm ${date}` });
      };
      stopRef.current = finish;
      setRunning(true);
      if (source !== "file") window.setTimeout(() => void finish(), MAX_RECORDING_MS);
      track.addEventListener("ended", () => void finish());
      void fileSource?.ended.then(() => finish());
    } catch (cause) {
      translator?.destroy?.();
      fileSource?.stop();
      const name = cause instanceof Error ? cause.name : "";
      const code = name === "NotAllowedError" ? "NotAllowedError" : name === "NotFoundError" || name === "OverconstrainedError" ? "no-microphone" : cause instanceof Error ? cause.message : "unknown";
      console.error("Could not start recording", cause);
      setError(code === "NotAllowedError" && source === "microphone" ? recognitionError(uiLang, "microphone-denied") : RECOGNITION_KEYS[code] ? recognitionError(uiLang, code) : t(uiLang, "notice.recognition.startFail"));
    }
  }

  if (!supported) return <div className="error-box" role="alert"><p>{recognitionError(uiLang, "tab-crash")}</p></div>;

  return (
    <section className="card" aria-label="Ghi âm hoặc tải file âm thanh">
      <h3>Tạo bài từ âm thanh</h3>
      {only !== "file" && (
        <div className="rec-tips">
          <div className="rec-tip" data-testid="rec-tip-tab">
            <strong>{t(uiLang, "import.recTabTitle")}</strong>
            <p>{t(uiLang, "import.recTabHint")}</p>
          </div>
          <div className="rec-tip" data-testid="rec-tip-microphone">
            <strong>{t(uiLang, "import.recMicTitle")}</strong>
            <p>{t(uiLang, "import.recMicHint")}</p>
          </div>
        </div>
      )}
      <p className="hint">{t(uiLang, "import.recLiveNote")}</p>

      {supported && availability === "downloadable" && (
        <div className="setting-row">
          <span>Cần gói nhận dạng tiếng Anh để chạy trên máy.</span>
          <button className="btn" disabled={installing} onClick={() => void install()}>{installing ? "Đang cài…" : "Cài gói nhận dạng"}</button>
        </div>
      )}
      {translateAvailability === "downloadable" && (
        <div className="setting-row">
          <span>Cần gói dịch {langLabel(pair.practice, "vi")}–{langLabel(pair.meaning, "vi")} để hiện bản dịch trực tiếp.</span>
          <button className="btn" disabled={installingTranslate || running} onClick={() => void installTranslate()}>{installingTranslate ? `Đang cài…${translateProgress}` : "Cài gói dịch"}</button>
        </div>
      )}
      {supported && needsConsent && (only !== "file" || pendingFile) && (
        <label className="consent">
          <input type="checkbox" checked={networkOk} onChange={(event) => setNetworkOk(event.target.checked)} />
          Tôi đồng ý để trình duyệt gửi âm thanh tới dịch vụ nhận dạng của nhà cung cấp trình duyệt.
        </label>
      )}

      {only === "file" && pendingFile && needsConsent && (
        <button className="btn primary" data-testid="audio-file-start" disabled={!networkOk || running} onClick={() => { const f = pendingFile; setPendingFile(null); if (f) void begin("file", f); }}>Bắt đầu xử lý file đã chọn</button>
      )}
      <div className="card-actions">
        {running
          ? (<>
            <span className="rec-indicator" data-testid="recording-indicator" role="status"><span className="rec-dot" aria-hidden="true" />Đang ghi…</span>
            <button className="btn" onClick={() => void stopRef.current?.()}>Dừng ({clock(elapsed)})</button>
          </>)
          : (
            <>
              {only !== "file" && <button className={`btn rec-tab-btn${preferredSource === "microphone" ? "" : " primary"}`} data-preferred-source={preferredSource === "microphone" ? undefined : "tab"} disabled={blocked} onClick={() => void begin("tab")}>Ghi âm từ tab</button>}
              {only !== "file" && <button className={`btn rec-mic-btn${preferredSource === "microphone" ? " primary" : ""}`} data-preferred-source={preferredSource === "microphone" ? "microphone" : undefined} disabled={blocked} onClick={() => void begin("microphone")}>Ghi âm bằng micro</button>}
              {only !== "record" && <label className={`btn${(!supported || (only !== "file" && blocked)) ? " disabled" : ""}`}>
                Tải file âm thanh
                <input
                  className="visually-hidden"
                  data-testid="audio-file"
                  type="file"
                  accept="audio/*"
                  disabled={!supported || (only !== "file" && blocked)}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    if (only === "file" && needsConsent) setPendingFile(file);
                    else void begin("file", file);
                  }}
                />
              </label>}
            </>
          )}
        {only !== "file" && <span className="rec-limit-note" data-testid="rec-limit-note">{tx(uiLang, "import.recLimitNote", { minutes: Math.round(MAX_RECORDING_MS / 60000) })}</span>}
      </div>

      {error && <div className="error-box" role="alert"><p>{error}</p></div>}
      {(running || live.length > 0) && (
        <div className="live" aria-live="polite" data-testid="live-text">
        <ol className="live-list">
          {live.flatMap((entry, entryIndex) => {
            const pieces = liveDisplayPieces(entry.text);
            return pieces.map((piece, pieceIndex) => (
              <li key={`${entryIndex}-${pieceIndex}`} data-testid="live-item">
                <p>{piece}</p>
                {pieceIndex === 0 && (entry.translation || entry.pending) && <p className="muted">{entry.translation ?? "…"}</p>}
              </li>
            ));
          })}
        </ol>
          {interim && <p className="muted">{interim}</p>}
        </div>
      )}
    </section>
  );
}

/** Guided sentence-by-sentence tab audio (ADR 0163 B4): focus a sentence, record its clip from the shared tab.
 * Cancel/permission denial leaves prior takes untouched (session.record only on a finished take). */
export function GuidedSentenceRecorder({ sentences, session, autoAdvance = false, loopSentence = false, onChange }: {
  sentences: string[]; session: GuidedTabAudioSession; autoAdvance?: boolean; loopSentence?: boolean; onChange: () => void;
}) {
  const [focused, setFocused] = useState(session.focusedIndex);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stopRef = useRef<(() => Promise<void>) | null>(null);
  const { stopPlayback } = useLessons();
  if (!sentences.length) return null;
  const idx = Math.min(focused, sentences.length - 1);
  async function recordFocused() {
    setBusy(true); setError("");
    try {
      const track = await captureTabAudio();
      stopPlayback();
      const recorder = recordTrack(track);
      stopRef.current = async () => {
        const blob = await recorder.stop();
        track.stop();
        if (blob.size > 0) {
          session.record(idx, blob, Math.round(performance.now() - recorder.startedAt));
          if (autoAdvance) { const next = session.nextUnrecorded(idx + 1); if (next >= 0) { session.focus(next); setFocused(next); } }
        }
        setBusy(false); stopRef.current = null; onChange();
      };
    } catch {
      setError("Không ghi được âm thanh tab cho câu này. Các câu đã ghi vẫn giữ nguyên.");
      setBusy(false);
    }
  }
  async function playCurrent() {
    const b = session.get(idx)?.blob; if (!b) return;
    const url = URL.createObjectURL(b); const audio = new Audio(url); audio.loop = loopSentence;
    try { await audio.play(); if (loopSentence) window.setTimeout(() => { audio.pause(); URL.revokeObjectURL(url); }, 5000); else audio.onended = () => URL.revokeObjectURL(url); }
    catch { URL.revokeObjectURL(url); }
  }
  return (
    <section className="card" aria-label="Ghi âm tab theo từng câu">
      <h3>Ghi âm tab theo từng câu</h3>
      <p className="hint">Câu {idx + 1}/{sentences.length}: {sentences[idx]} {session.has(idx) ? "· đã ghi" : ""}</p>
      <ol className="live-list">
        {sentences.map((text, i) => (
          <li key={i}><button type="button" className="btn small" aria-current={i === idx} onClick={() => { session.focus(i); setFocused(i); }}>{i + 1}. {text} {session.has(i) ? "✓" : ""}</button></li>
        ))}
      </ol>
      <div className="card-actions">
        {!busy ? <button type="button" className="btn primary" onClick={() => void recordFocused()}>Ghi câu này từ tab</button>
          : <button type="button" className="btn" onClick={() => void stopRef.current?.()}>Dừng ghi câu này</button>}
        <button type="button" className="btn" disabled={busy || !session.has(idx)} onClick={() => void playCurrent()}>{loopSentence ? "Nghe lặp câu này" : "Nghe câu này"}</button>
      </div>
      {error && <div className="error-box" role="alert"><p>{error}</p></div>}
    </section>
  );
}

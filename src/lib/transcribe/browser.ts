import { Availability, Transcriber, TranscribeOptions, TranscribeSession } from "./engine";

type ResultLike = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<ResultLike> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = {
  new (): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (options: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

function ctor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** The browser's built-in speech recognition, fed from an audio track. */
export const browserTranscriber: Transcriber = {
  id: "browser",
  label: "Nhận dạng của trình duyệt",
  supported: () => Boolean(ctor()),
  async availability(lang: string): Promise<Availability> {
    const Recognition = ctor();
    if (!Recognition?.available) return "unavailable";
    try {
      const result = await Recognition.available({ langs: [lang], processLocally: true });
      return result === "available" || result === "downloadable" ? result : "unavailable";
    } catch (error) {
      console.error("Speech recognition availability check failed", error);
      return "unavailable";
    }
  },
  async install(lang: string) {
    const Recognition = ctor();
    if (!Recognition?.install) return false;
    try {
      return await Recognition.install({ langs: [lang], processLocally: true });
    } catch (error) {
      console.error("Speech recognition install failed", error);
      return false;
    }
  },
  start(track: MediaStreamTrack | null, options: TranscribeOptions): TranscribeSession {
    const Recognition = ctor();
    if (!Recognition) throw new Error("speech recognition is not supported");
    const startedAt = performance.now();
    let stopping = false;
    let restartTimer: number | undefined;
    let restarts = 0;
    let finished: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      finished = resolve;
    });
    let current: Recognition;

    const begin = () => {
      const recognition = new Recognition();
      current = recognition;
      recognition.lang = options.lang;
      recognition.continuous = true;
      recognition.interimResults = true;
      if (!options.allowNetwork) recognition.processLocally = true;
      recognition.onresult = (event) => {
        restarts = 0;
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const text = result[0].transcript.trim();
          if (result.isFinal) {
            if (text) options.onSegment({ text, atMs: Math.round(performance.now() - startedAt) });
            options.onInterim?.("");
          } else {
            options.onInterim?.(text);
          }
        }
      };
      recognition.onerror = (event) => {
        if (event.error === "no-speech" || event.error === "aborted") return;
        stopping = true;
        options.onError?.(event.error);
      };
      // Chrome ends a session after a pause in speech, so start a new one until the learner stops.
      // ADR 0141: back off instead of restarting in a tight loop — on Chromium
      // forks where start() fails fast (no on-device model, service denied),
      // an immediate onend→start cycle hammers the main thread and reads as
      // jank. Delay grows 300ms→3s and gives up after 10 empty restarts.
      recognition.onend = () => {
        if (stopping) return finished();
        restarts += 1;
        if (restarts > 10) {
          options.onError?.("restart-failed");
          return finished();
        }
        const delay = Math.min(3000, 300 * 2 ** (restarts - 1));
        restartTimer = window.setTimeout(() => {
          if (stopping) return finished();
          try {
            begin();
          } catch (error) {
            console.error("Could not restart speech recognition", error);
            options.onError?.("restart-failed");
            finished();
          }
        }, delay);
      };
      if (track) recognition.start(track);
      else recognition.start();
    };
    begin();

    return {
      stop() {
        stopping = true;
        window.clearTimeout(restartTimer);
        try {
          current.stop();
        } catch (error) {
          console.error("Could not stop speech recognition", error);
          finished();
        }
        return done;
      },
    };
  },
};

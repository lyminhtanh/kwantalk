import type { Availability, Transcriber, TranscribeOptions, TranscribeSession } from "./engine.ts";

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
  prototype?: { start?: (...args: unknown[]) => void };
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (options: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

function ctor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/**
 * Track-feeding (`recognition.start(track)`) is NOT the standard API: the standard
 * `start()` takes no arguments and Chrome silently ignores a track argument, leaving
 * recognition listening to the default microphone. Only claim support when the
 * constructor's `start` actually declares a parameter; otherwise the caller must
 * play the track audibly so the default microphone hears what the user hears.
 * Exported for tests.
 */
export function supportsTrackFeeding(Recognition: RecognitionCtor | undefined): boolean {
  return Boolean(Recognition?.prototype?.start && Recognition.prototype.start.length >= 1);
}

/** Errors that will not recover by restarting the same session. */
export const FATAL_ERRORS = new Set(["not-allowed", "service-not-allowed", "language-not-supported", "bad-grammar"]);
/** Transient errors: restart the session instead of killing the whole recording. */
export const TRANSIENT_ERRORS = new Set(["network", "no-speech", "audio-capture", "aborted"]);
/** Consecutive transient failures with no segment in between before giving up. */
export const MAX_CONSECUTIVE_TRANSIENT_ERRORS = 5;

/** The browser's built-in speech recognition, fed from the microphone or an audibly played track. */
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
    const startedAt = Number.isFinite(options.startedAt) ? options.startedAt! : performance.now();
    let stopping = false;
    let restartTimer: number | undefined;
    let restarts = 0;
    let transientStreak = 0;
    let lastTransientError: string | null = null;
    let segmentsSeen = 0;
    let playback: { pause(): void; srcObject: MediaStream | null } | null = null;
    let finishedResolve: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      finishedResolve = resolve;
    });
    const finish = () => {
      if (playback) {
        try { playback.pause(); } catch { /* already gone */ }
        playback = null;
      }
      finishedResolve();
    };
    let current: Recognition | undefined;

    const begin = (processLocally: boolean) => {
      const recognition = new Recognition();
      current = recognition;
      recognition.lang = options.lang;
      recognition.continuous = true;
      recognition.interimResults = true;
      // Never force on-device mode the device cannot serve: processLocally is set
      // only after availability() reports the language pack is actually present.
      if (processLocally) recognition.processLocally = true;
      recognition.onresult = (event) => {
        restarts = 0;
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          const text = result[0].transcript.trim();
          if (result.isFinal) {
            if (text) {
              transientStreak = 0;
              lastTransientError = null;
              segmentsSeen += 1;
              options.onSegment({ text, atMs: Math.round(performance.now() - startedAt) });
            }
            options.onInterim?.("");
          } else {
            options.onInterim?.(text);
          }
        }
      };
      recognition.onerror = (event) => {
        if (FATAL_ERRORS.has(event.error)) {
          stopping = true;
          options.onError?.(event.error);
          return;
        }
        if (TRANSIENT_ERRORS.has(event.error)) {
          // Do NOT stop the session: onend restarts it. Only give up after a
          // streak of transient failures with nothing recognized in between,
          // and then report the real last cause.
          if (event.error === "network" || event.error === "audio-capture") {
            transientStreak += 1;
            lastTransientError = event.error;
            if (transientStreak >= MAX_CONSECUTIVE_TRANSIENT_ERRORS) {
              stopping = true;
              options.onError?.(event.error);
            }
          }
          return;
        }
        stopping = true;
        options.onError?.(event.error);
      };
      // Chrome ends a session after a pause in speech, so start a new one until the learner stops.
      // ADR 0141: back off instead of restarting in a tight loop — on Chromium
      // forks where start() fails fast (no on-device model, service denied),
      // an immediate onend→start cycle hammers the main thread and reads as
      // jank. Delay grows 300ms→3s and gives up after 10 empty restarts.
      recognition.onend = () => {
        if (stopping) return finish();
        restarts += 1;
        if (restarts > 10) {
          options.onError?.("restart-failed");
          return finish();
        }
        const delay = Math.min(3000, 300 * 2 ** (restarts - 1));
        restartTimer = window.setTimeout(() => {
          if (stopping) return finish();
          try {
            begin(processLocally);
          } catch (error) {
            console.error("Could not restart speech recognition", error);
            options.onError?.("restart-failed");
            finish();
          }
        }, delay);
      };
      if (track && supportsTrackFeeding(Recognition)) {
        recognition.start(track);
      } else {
        // Standard start(): recognition hears the default microphone. For the
        // microphone source that is exactly right; for a tab/file track we must
        // play it through the speakers so the microphone hears the audio.
        if (track && options.playbackTrack && typeof document !== "undefined") {
          const element = document.createElement("audio") as HTMLAudioElement & { srcObject: MediaStream | null };
          element.srcObject = new MediaStream([track]);
          playback = element;
          try { void element.play().catch(() => undefined); } catch { /* playback is best-effort; recognition still starts */ }
        }
        recognition.start();
      }
    };

    // Resolve processLocally before the first begin(): with network allowed we
    // never force on-device; without it, only an actually-available pack may be
    // forced — otherwise fail fast with a cause the user can act on.
    void (async () => {
      if (stopping) return;
      if (options.allowNetwork) {
        begin(false);
        return;
      }
      // No available() API (older engines, the guide-voice mock): keep legacy behaviour and let the engine decide.
      const packet = Recognition.available ? await Recognition.available({ langs: [options.lang], processLocally: true }).catch(() => "unavailable") : "available";
      if (stopping) return;
      if (packet === "available") {
        begin(true);
      } else {
        stopping = true;
        options.onError?.("on-device-unavailable");
        finish();
      }
    })();

    return {
      stop() {
        stopping = true;
        // Nothing was ever recognized and a transient failure is still unresolved
        // (session restarted or not): surface that real last cause instead of a
        // generic "no sentences" so the user can act on it (ADR 0142/0072).
        if (!segmentsSeen && transientStreak > 0 && lastTransientError) options.onError?.(lastTransientError);
        window.clearTimeout(restartTimer);
        try {
          current?.stop();
        } catch (error) {
          console.error("Could not stop speech recognition", error);
          finish();
        }
        return done;
      },
    };
  },
};

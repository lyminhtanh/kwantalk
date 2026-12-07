import { TRANSCRIBERS } from "./transcribe";

export type ListenOutcome = { heard: string; error?: string; cancelled: boolean };
export type Listening = { done: Promise<ListenOutcome>; cancel: () => void };

/** How long to wait for more words after a result, and how long past the window a person may still be speaking.
 * The settle gap must outlast a natural mid-sentence pause (a breath, a phrase break): the microphone
 * stays on until the learner falls silent for this long, not for a fixed 800ms after the first phrase. */
const SETTLE_MS = 2000;
const OVERRUN_MS = 3000;

/**
 * Listens with the microphone for one spoken answer. It ends when a result has settled, when the window
 * passes with nobody speaking, or when speech runs past the window by more than OVERRUN_MS.
 */
export function listen(options: { lang: string; allowNetwork: boolean; windowMs: number }): Listening {
  const transcriber = TRANSCRIBERS[0];
  const parts: string[] = [];
  let speaking = false;
  let finished = false;
  let error: string | undefined;
  let cancelled = false;
  let settle: number | undefined;
  const timers: number[] = [];
  let session: { stop: () => Promise<void> } | null = null;
  let resolve: (outcome: ListenOutcome) => void = () => {};
  const done = new Promise<ListenOutcome>((r) => {
    resolve = r;
  });

  const finish = () => {
    if (finished) return;
    finished = true;
    timers.forEach((timer) => window.clearTimeout(timer));
    window.clearTimeout(settle);
    const stopped = session ? session.stop().catch((cause: unknown) => console.error("Could not stop listening", cause)) : Promise.resolve();
    void stopped.then(() => resolve({ heard: parts.join(" ").trim(), error, cancelled }));
  };

  /** (Re)arms the settle timer. Resuming speech cancels it (see onInterim), and firing while speech is
   * still coming in re-arms instead of finishing — the mic must not die mid-sentence. */
  const armSettle = () => {
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      if (speaking && !finished) armSettle();
      else finish();
    }, SETTLE_MS);
  };

  try {
    session = transcriber.start(null, {
      lang: options.lang,
      allowNetwork: options.allowNetwork,
      onSegment: (segment) => {
        parts.push(segment.text);
        speaking = false;
        armSettle();
      },
      onInterim: (text) => {
        speaking = text.length > 0;
        // Speech resumed inside the settle gap: the answer is not over yet, keep the mic on.
        if (text) window.clearTimeout(settle);
      },
      onError: (code) => {
        error = code;
        finish();
      },
    });
    timers.push(window.setTimeout(() => {
      if (!speaking && !parts.length) finish();
    }, options.windowMs));
    timers.push(window.setTimeout(finish, options.windowMs + OVERRUN_MS));
  } catch (cause) {
    console.error("Could not start listening", cause);
    error = "unsupported";
    finish();
  }

  return {
    done,
    cancel: () => {
      cancelled = true;
      finish();
    },
  };
}

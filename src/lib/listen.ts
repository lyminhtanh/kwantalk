import { TRANSCRIBERS } from "./transcribe";
import { createListenWindow, LISTEN_SETTLE_MS } from "./listen-window";

export type ListenOutcome = { heard: string; error?: string; cancelled: boolean };
export type Listening = { done: Promise<ListenOutcome>; cancel: () => void };

/**
 * Listens with the microphone for one spoken answer. The window ends at its single deadline
 * (see listen-window.ts): `windowMs` while nobody speaks, extended by fresh speech instead of
 * cutting it off, and never closed early by a settle timer mid-answer. `onDeadline` reports the
 * initial deadline and every extension so the countdown ring can share the same clock (ADR 0131).
 */
export function listen(options: {
  lang: string;
  allowNetwork: boolean;
  windowMs: number;
  /** One-shot callers without a ring (guide mic, practice dialog) keep the pre-0131 settle finish. */
  settleEnds?: boolean;
  onDeadline?: (deadlineAt: number, startedAt: number) => void;
}): Listening {
  const transcriber = TRANSCRIBERS[0];
  const parts: string[] = [];
  let finished = false;
  let error: string | undefined;
  let cancelled = false;
  let deadlineTimer: number | undefined;
  let session: { stop: () => Promise<void> } | null = null;
  let resolve: (outcome: ListenOutcome) => void = () => {};
  const done = new Promise<ListenOutcome>((r) => {
    resolve = r;
  });

  const win = createListenWindow(Date.now(), options.windowMs, LISTEN_SETTLE_MS, { settleEnds: options.settleEnds });
  options.onDeadline?.(win.deadlineAt, win.startedAt);

  const finish = () => {
    if (finished) return;
    finished = true;
    window.clearTimeout(deadlineTimer);
    const stopped = session ? session.stop().catch((cause: unknown) => console.error("Could not stop listening", cause)) : Promise.resolve();
    void stopped.then(() => resolve({ heard: parts.join(" ").trim(), error, cancelled }));
  };

  /** (Re)arms the wake-up at the current deadline. Firing while speech is still coming in re-arms
   * at the extended deadline instead of finishing — the mic must not die mid-sentence. */
  const armDeadline = () => {
    window.clearTimeout(deadlineTimer);
    deadlineTimer = window.setTimeout(() => {
      if (win.due(Date.now())) finish();
      else armDeadline();
    }, Math.max(0, win.nextWakeAt(Date.now()) - Date.now()));
  };

  const noteActivity = () => {
    const before = win.deadlineAt;
    const deadlineAt = win.noteActivity(Date.now());
    if (deadlineAt !== before) options.onDeadline?.(deadlineAt, win.startedAt);
    armDeadline();
  };

  try {
    session = transcriber.start(null, {
      lang: options.lang,
      allowNetwork: options.allowNetwork,
      onSegment: (segment) => {
        parts.push(segment.text);
        const before = win.deadlineAt;
        const deadlineAt = win.noteSegment(Date.now());
        if (deadlineAt !== before) options.onDeadline?.(deadlineAt, win.startedAt);
        armDeadline();
      },
      onInterim: (text) => {
        if (text) noteActivity();
        else { win.noteSilence(); armDeadline(); }
      },
      onError: (code) => {
        error = code;
        finish();
      },
    });
    armDeadline();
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

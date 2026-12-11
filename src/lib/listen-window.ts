/**
 * The single deadline shared by the microphone window and the speaking countdown ring (ADR 0129).
 *
 * Both surfaces used to run on different clocks: the ring counted `pauseAfterMs` while the mic
 * listened for `pauseAfterMs + 2000`, a settle timer could close the mic early during a hesitant
 * mid-answer pause, and a hard overrun cap could cut the mic mid-speech without warning. Now there
 * is ONE deadline: it starts at `startedAt + windowMs`, speech activity (interim or a settled
 * segment) may only push it later — to `now + settleMs` — and the window is due only once the
 * deadline has passed while nobody is speaking. Activity therefore extends the window instead of
 * being cut by it, and silence ends it exactly when the ring reaches zero.
 */
export const LISTEN_SETTLE_MS = 2000;

export type ListenWindow = {
  /** Absolute timestamp the window started at. */
  readonly startedAt: number;
  /** Current absolute deadline; grows as speech activity arrives, never shrinks. */
  deadlineAt: number;
  /** True while interim speech is coming in. */
  speaking: boolean;
  /** Record interim/final speech at `now`; returns the (possibly extended) deadline. */
  noteActivity: (now: number) => number;
  /** Record the end of speech at `now` (empty interim). The deadline is unchanged. */
  noteSilence: () => void;
  /** True when the deadline has passed and nobody is speaking. */
  due: (now: number) => boolean;
};

export function createListenWindow(startedAt: number, windowMs: number, settleMs: number = LISTEN_SETTLE_MS): ListenWindow {
  const win: ListenWindow = {
    startedAt,
    deadlineAt: startedAt + windowMs,
    speaking: false,
    noteActivity: (now) => {
      win.speaking = true;
      win.deadlineAt = Math.max(win.deadlineAt, now + settleMs);
      return win.deadlineAt;
    },
    noteSilence: () => {
      win.speaking = false;
    },
    due: (now) => !win.speaking && now >= win.deadlineAt,
  };
  return win;
}

/** Fraction of the ring still to empty (1 at the start, 0 at the deadline), clamped to [0, 1]. */
export function listenWindowRemaining(startedAt: number, deadlineAt: number, now: number): number {
  const total = deadlineAt - startedAt;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, (deadlineAt - now) / total));
}

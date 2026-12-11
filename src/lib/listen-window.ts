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
  /** Record interim speech at `now`; returns the (possibly extended) deadline. */
  noteActivity: (now: number) => number;
  /** Record a final segment at `now`. In settle mode this arms the settle finish; in ring-synced
   * mode it only extends the deadline like activity does, so the mic never dies mid-answer. */
  noteSegment: (now: number) => number;
  /** Record the end of speech at `now` (empty interim). The deadline is unchanged. */
  noteSilence: () => void;
  /** True when the window should finish: past the deadline (or settle/hard cap) and not speaking. */
  due: (now: number) => boolean;
  /** Earliest timestamp worth waking to re-check `due` (the scheduler's next timeout). */
  nextWakeAt: (now: number) => number;
};

/**
 * `settleEnds` preserves the pre-ADR-0129 behaviour for one-shot callers (guide mic, practice
 * dialog) that have no countdown ring to sync with: a final segment ends the window after
 * `settleMs` of quiet, and a hard cap at `windowMs + overrunMs` bounds continuous speech.
 * The player leaves it false so its ring and mic share the single extending deadline.
 */
export function createListenWindow(
  startedAt: number,
  windowMs: number,
  settleMs: number = LISTEN_SETTLE_MS,
  options: { settleEnds?: boolean; overrunMs?: number } = {},
): ListenWindow {
  const settleEnds = options.settleEnds ?? false;
  const hardCapAt = settleEnds ? startedAt + windowMs + (options.overrunMs ?? 3000) : Number.POSITIVE_INFINITY;
  let settleAt: number | null = null;
  const win: ListenWindow = {
    startedAt,
    deadlineAt: startedAt + windowMs,
    speaking: false,
    noteActivity: (now) => {
      win.speaking = true;
      settleAt = null;
      win.deadlineAt = Math.max(win.deadlineAt, now + settleMs);
      return win.deadlineAt;
    },
    noteSegment: (now) => {
      win.speaking = false;
      if (settleEnds) settleAt = now + settleMs;
      win.deadlineAt = Math.max(win.deadlineAt, now + settleMs);
      return win.deadlineAt;
    },
    noteSilence: () => {
      win.speaking = false;
    },
    due: (now) => {
      if (now >= hardCapAt) return true;
      if (win.speaking) return false;
      if (settleEnds && settleAt !== null) return now >= settleAt;
      return now >= win.deadlineAt;
    },
    nextWakeAt: (now) => {
      if (win.speaking) {
        if (settleEnds) return hardCapAt;
        // Still speaking at/past the deadline: poll shortly instead of spinning on a 0ms timer.
        return now >= win.deadlineAt ? now + 250 : win.deadlineAt;
      }
      if (settleEnds && settleAt !== null) return Math.min(settleAt, hardCapAt);
      return Math.min(win.deadlineAt, hardCapAt);
    },
  };
  return win;
}

/** Fraction of the ring still to empty (1 at the start, 0 at the deadline), clamped to [0, 1]. */
export function listenWindowRemaining(startedAt: number, deadlineAt: number, now: number): number {
  const total = deadlineAt - startedAt;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, (deadlineAt - now) / total));
}

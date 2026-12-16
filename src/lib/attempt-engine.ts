import { autoGradeForLastAttempt, frozenCountdown, frozenRemainingMs, resumedWindow } from "./grade-auto.ts";
import { scoreAttempt, type Attempt } from "./score.ts";

/**
 * Attempt engine — the seam owning one Lượt luyện (ADR 0179).
 *
 * Interface: feed listen-adapter outcomes in (`ingest`), then resolve the
 * Câu exactly once via `tap` (learner self-grade), `expire` (countdown
 * ran out — auto-grades from the last non-silent attempt, ADR 0171), or
 * `micError` (recognition failed — falls back to self-grade, ADR 0048).
 * The deadline module owns freeze/resume budget math (ADR 0171 §2).
 * Resolution is a plain result; adapters (player providers, practice.tsx)
 * own side effects: withAttempt/withGrade persistence, notices, playback.
 */

export type ListenOutcome =
  | { kind: "heard"; text: string }
  | { kind: "silent" }
  | { kind: "error" };

export type ResolutionSource = "machine" | "tap" | "auto-expiry" | "mic-error";
export type ResolutionNotice = "auto-ok" | "auto-no" | "auto-no-silent" | "mic-fallback" | null;

export type Resolution = {
  source: ResolutionSource;
  ok: boolean;
  attempt: Attempt | null;
  notice: ResolutionNotice;
};

/** One deadline countdown (ADR 0171 §2): freeze keeps the remaining
 * budget; resume re-arms that same budget on a new clock. Replaces the
 * duplicated ref-tick math in the player countdown components. */
export function createDeadline(totalMs: number, startedAt: number) {
  let start = startedAt;
  let end = startedAt + Math.max(0, totalMs);
  return {
    get startedAt() { return start; },
    get deadlineAt() { return end; },
    get totalMs() { return Math.max(0, end - start); },
    remainingAt(nowMs: number): number {
      return frozenRemainingMs(end, nowMs);
    },
    freeze(nowMs: number): { remainingMs: number; seconds: number; fraction: number } {
      const remainingMs = frozenRemainingMs(end, nowMs);
      const c = frozenCountdown(remainingMs, Math.max(0, end - start));
      return { remainingMs, seconds: c.seconds, fraction: c.fraction };
    },
    resume(remainingMs: number, nowMs: number): { startedAt: number; deadlineAt: number } {
      const w = resumedWindow(remainingMs, nowMs);
      start = w.startedAt;
      end = w.deadlineAt;
      return w;
    },
  };
}
export type Deadline = ReturnType<typeof createDeadline>;

export function createAttemptEngine(target: string) {
  let last: Attempt | null = null;
  let resolved: Resolution | null = null;
  const settle = (r: Resolution): Resolution => {
    resolved = resolved ?? r;
    return resolved;
  };
  return {
    /** Record one listen-adapter outcome. A correct-enough heard text
     * resolves immediately as machine-ok (ADR 0171 machine tally);
     * silent/error never resolve here — expiry/self-grade decides. */
    ingest(outcome: ListenOutcome): Attempt | null {
      if (outcome.kind !== "heard") return null;
      const attempt = scoreAttempt(target, outcome.text);
      if (attempt.level !== "silent") last = attempt;
      return attempt;
    },
    get lastAttempt(): Attempt | null { return last; },
    get resolution(): Resolution | null { return resolved; },
    /** Learner tap (Ổn/Chưa ổn) — always overrides any auto outcome. */
    tap(ok: boolean): Resolution {
      return settle({ source: "tap", ok, attempt: last, notice: null });
    },
    /** Countdown expiry with no tap: auto-grade from the last non-silent
     * attempt (>= 0.90 Ổn; below/silent/none Chưa ổn, silent names itself). */
    expire(): Resolution {
      const ok = autoGradeForLastAttempt(last);
      const notice: ResolutionNotice = ok ? "auto-ok" : last ? "auto-no" : "auto-no-silent";
      return settle({ source: "auto-expiry", ok, attempt: last, notice });
    },
    /** Mic/recognition error (ADR 0048): the Câu falls back to self-grade;
     * no machine verdict is fabricated from a failed listen. */
    micError(): Resolution {
      return settle({ source: "mic-error", ok: false, attempt: last, notice: "mic-fallback" });
    },
  };
}
export type AttemptEngine = ReturnType<typeof createAttemptEngine>;

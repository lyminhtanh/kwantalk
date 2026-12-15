import { CORRECT_AT, type Attempt } from "./score.ts";

/** ADR 0171: when the inline grade countdown expires with no tap, auto-grade
 * from the learner's last non-silent spoken attempt: score >= CORRECT_AT
 * (0.90) => Ổn (true); anything else, a silent attempt, or no attempt at
 * all => Chưa ổn (false). A manual tap always overrides this. */
export function autoGradeForLastAttempt(last: Attempt | null): boolean {
  if (!last || last.level === "silent") return false;
  return last.score >= CORRECT_AT;
}

/** Milliseconds left on a grade window frozen at `nowMs` (never negative). */
export function frozenRemainingMs(deadlineAt: number, nowMs: number): number {
  return Math.max(0, deadlineAt - nowMs);
}

/** The window a resumed countdown runs on: same remaining budget, new clock. */
export function resumedWindow(remainingMs: number, nowMs: number): { startedAt: number; deadlineAt: number } {
  return { startedAt: nowMs, deadlineAt: nowMs + Math.max(0, remainingMs) };
}

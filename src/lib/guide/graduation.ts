/** Assistant graduation (ADR 0174): after the learner sends their own questions
 *  (typed/Enter, not sample-chip taps), the onboarding greeting, sample
 *  questions and "Làm ngay" block stop showing by default; a quiet link brings
 *  them back for the session. First-run experience is unchanged. */
export const OWN_QUESTIONS_KEY = "kwankii.guide-own-questions.v1";
export const GRADUATION_THRESHOLD = 2;

export function isGraduated(ownQuestionCount: number): boolean {
  return ownQuestionCount >= GRADUATION_THRESHOLD;
}

/** Manual graduation (r6 longterm): same persisted threshold as the auto path,
 *  so a veteran on a fresh profile can opt out of onboarding from the sheet itself. */
export function graduateNow(current: number): number {
  return Math.max(Math.max(0, current), GRADUATION_THRESHOLD);
}

export function nextOwnQuestionCount(current: number): number {
  return Math.max(0, current) + 1;
}

export function parseOwnQuestionCount(raw: string | null): number {
  const value = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

// Checks a model's answer for the guide before the learner sees it (ADR 0017). Pure, so Node tests can load it.

export const MAX_ANSWER_CHARS = 600;
export const MAX_PASSAGES = 3;

export type GuidePassage = { id: string; title: string; text: string };

/** The passages sent with a question, cut to what the Worker accepts. */
export function passagesForModel(passages: readonly GuidePassage[]): GuidePassage[] {
  return passages.slice(0, MAX_PASSAGES).map((passage) => ({ id: passage.id, title: passage.title.slice(0, 120), text: passage.text.slice(0, 800) }));
}

/**
 * The answer and the passages it names, or null when anything is wrong: not an object, no text, text too long,
 * no passage named, or a named passage that was never sent. The learner then sees the guide cards alone.
 */
export function validateGuideAnswer(raw: unknown, sentIds: readonly string[]): { answer: string; used: string[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const { answer, used } = raw as { answer?: unknown; used?: unknown };
  if (typeof answer !== "string" || !Array.isArray(used)) return null;
  const text = answer.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!text || text.length > MAX_ANSWER_CHARS) return null;
  if (!used.length || used.some((id) => typeof id !== "string" || !sentIds.includes(id))) return null;
  return { answer: text, used: [...new Set(used as string[])] };
}

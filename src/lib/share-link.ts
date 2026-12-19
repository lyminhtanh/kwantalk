import type { Lesson, SentencePair } from "./lessons";

export function makeShareLink(origin: string, lesson: Lesson): string | null {
  try {
    const payload = JSON.stringify({ id: lesson.id, title: lesson.title, pairs: lesson.pairs });
    const encoded = btoa(payload).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `${origin}/share#lesson=${encoded}`;
  } catch {
    return null;
  }
}

export function readShareLink(hash: string): Lesson | null {
  try {
    const match = hash.match(/^#lesson=([A-Za-z0-9_-]+)$/);
    if (!match) return null;
    const base64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const { id, title, pairs } = JSON.parse(payload);
    const lesson: Lesson = {
      id,
      title,
      pairs: pairs as SentencePair[],
      createdAt: new Date().toISOString(),
      currentIndex: 0,
      completed: false,
    };
    return lesson;
  } catch {
    return null;
  }
}

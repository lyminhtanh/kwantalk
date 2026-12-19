import * as pako from "pako";
import type { Lesson, SentencePair } from "./lessons";

export function makeShareLink(origin: string, lesson: Lesson): string | null {
  try {
    const payload = JSON.stringify({ id: lesson.id, title: lesson.title, pairs: lesson.pairs });
    const compressed = pako.deflate(payload);
    const binary = Array.from(compressed, (byte) => String.fromCharCode(byte)).join("");
    const base64url = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `${origin}/share#lesson=${base64url}`;
  } catch {
    return null;
  }
}

export function readShareLink(hash: string): Lesson | null {
  try {
    const match = hash.match(/^#lesson=([A-Za-z0-9_-]+)$/);
    if (!match) return null;
    const base64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
    const compressed = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const payload = new TextDecoder().decode(pako.inflate(compressed));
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

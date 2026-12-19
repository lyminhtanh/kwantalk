import { deflate, inflate } from "pako";
import type { Lesson, SentencePair } from "./lessons";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function makeShareLink(origin: string, lesson: Lesson): string | null {
  try {
    const payload = JSON.stringify({ id: lesson.id, title: lesson.title, pairs: lesson.pairs });
    const encoded = toBase64Url(deflate(encoder.encode(payload)));
    return `${origin}/share#lesson=${encoded}`;
  } catch {
    return null;
  }
}

export function readShareLink(hash: string): Lesson | null {
  try {
    const match = hash.match(/^#lesson=([A-Za-z0-9_-]+)$/);
    if (!match) return null;
    const payload = decoder.decode(inflate(fromBase64Url(match[1])));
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

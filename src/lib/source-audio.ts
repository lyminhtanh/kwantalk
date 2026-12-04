import { getAudio } from "./audio-store";

let current: { audio: HTMLAudioElement; url: string; timer?: number; onStop?: () => void } | null = null;

export function stopSourceAudio() {
  if (!current) return;
  const entry = current;
  current = null;
  window.clearTimeout(entry.timer);
  entry.audio.pause();
  URL.revokeObjectURL(entry.url);
  entry.onStop?.();
}

/** Plays a lesson's recording, all of it or one clip. Resolves false when the lesson has no recording. */
export async function playSourceAudio(lessonId: string, clip?: { startMs: number; endMs: number }, onStop?: () => void): Promise<boolean> {
  stopSourceAudio();
  const stored = await getAudio(lessonId);
  if (!stored) return false;
  const url = URL.createObjectURL(stored.blob);
  const audio = new Audio(url);
  const entry: NonNullable<typeof current> = { audio, url, onStop };
  current = entry;
  audio.onended = () => {
    if (current === entry) stopSourceAudio();
  };
  if (clip) {
    audio.currentTime = clip.startMs / 1000;
    entry.timer = window.setTimeout(() => {
      if (current === entry) stopSourceAudio();
    }, Math.max(clip.endMs - clip.startMs, 300));
  }
  await audio.play();
  return true;
}

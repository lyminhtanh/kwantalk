import { getAudio } from "./audio-store";
import { clipWaitMs } from "./lessons";

export { clipWaitMs };

type Clip = { startMs: number; endMs: number };
type Entry = { audio: HTMLAudioElement; url: string; timer?: number; onStop?: () => void; resolveWait?: () => void };
let current: Entry | null = null;

export function stopSourceAudio() {
  if (!current) return;
  const entry = current;
  current = null;
  if (entry.timer !== undefined) window.clearTimeout(entry.timer);
  // Best-effort teardown (ADR 0157): a throwing element/URL must not break stop.
  try {
    entry.audio.pause();
  } catch {
    // ignore
  }
  try {
    URL.revokeObjectURL(entry.url);
  } catch {
    // ignore
  }
  entry.resolveWait?.();
  entry.onStop?.();
}

export async function hasSourceAudio(lessonId: string): Promise<boolean> {
  try {
    return Boolean(await getAudio(lessonId));
  } catch {
    return false;
  }
}

/** Plays a lesson's recording, all of it or one clip. Resolves false when the lesson has no recording. */
export async function playSourceAudio(lessonId: string, clip?: Clip, onStop?: () => void): Promise<boolean> {
  stopSourceAudio();
  const stored = await getAudio(lessonId);
  if (!stored) return false;
  const url = URL.createObjectURL(stored.blob);
  const audio = new Audio(url);
  const entry: Entry = { audio, url, onStop };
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
  try {
    await audio.play();
  } catch (error) {
    // Clean up so a rejected play() leaves no dangling entry/timer (ADR 0157).
    if (current === entry) stopSourceAudio();
    throw error;
  }
  return true;
}

/**
 * Awaitable clip playback for the learning flow (ADR 0074): seeks to startMs, honours
 * playbackRate, and resolves only when the clip reaches endMs / ends — or when
 * stopSourceAudio() cancels it. Resolves false when the lesson has no recording;
 * rejects when the element reports a playback error (callers fall back to TTS per step).
 */
export async function playClipAwaitable(lessonId: string, clip: Clip, rate = 1): Promise<boolean> {
  stopSourceAudio();
  const stored = await getAudio(lessonId);
  if (!stored) return false;
  return playBlobClipAwaitable(stored.blob, clip, rate);
}

/**
 * ADR 0138: same awaitable clip playback from an in-memory Blob that has no
 * lessonId yet — the import review screen previews slices of the just-recorded
 * audio (held only in the create-lesson session state) before the lesson is saved.
 */
export async function playBlobClipAwaitable(blob: Blob, clip: Clip, rate = 1): Promise<boolean> {
  stopSourceAudio();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  const entry: Entry = { audio, url };
  current = entry;
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  audio.playbackRate = safeRate;
  // ADR 0135: seek only once metadata is in — seeking a fresh element before
  // `loadedmetadata` can be dropped (or reject on play), silently losing the clip.
  if (audio.readyState === 0) {
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, 3000);
      audio.onloadedmetadata = () => { window.clearTimeout(timer); resolve(); };
    });
    if (current !== entry) return true;
  }
  audio.currentTime = clip.startMs / 1000;
  const done = new Promise<void>((resolve) => {
    entry.resolveWait = resolve;
  });
  const finish = () => {
    if (current === entry) stopSourceAudio();
  };
  audio.onended = finish;
  audio.ontimeupdate = () => {
    if (audio.currentTime >= clip.endMs / 1000) finish();
  };
  entry.timer = window.setTimeout(finish, clipWaitMs(clip, safeRate));
  try {
    await audio.play();
  } catch (error) {
    if (current === entry) stopSourceAudio();
    throw error;
  }
  await done;
  return true;
}

/** Plays a whole in-memory blob (system-feed mp3, ADR 0169) and resolves when it ends or is stopped. */
export async function playBlobFullAwaitable(blob: Blob, rate = 1): Promise<boolean> {
  return playBlobClipAwaitable(blob, { startMs: 0, endMs: 600_000 }, rate);
}

import { looksLikeZip, zipFormat } from "./archive";
import { getAudio, MAX_TOTAL_BYTES, deleteAudio, saveAudio, totalAudioBytes } from "./audio-store";
import { isLessonStore, Lesson, LessonStore, mergeImportWithIds } from "./lessons";
import { listClips, putClip } from "./voice-cache";

/** `voices` are the learner's voice choices (never the Worker URL or key, which are secrets). */
export type BackupOptions = { recordings: boolean; voice: boolean; voices?: Record<string, string> };
export type ImportSummary = { lessons: number; recordings: number; skippedRecordings: number; voice: number; voices: Record<string, string> };

type Manifest = {
  version: 1;
  recordings: { lessonId: string; file: string; durationMs: number; createdAt: string }[];
  voice: { key: string; file: string; lastUsed: number }[];
  voices?: Record<string, string>;
};

const stamp = () => new Date().toISOString().slice(0, 10);

/** A plain JSON backup, or a zip when the learner chose to include audio. */
export async function buildBackup(store: LessonStore, options: BackupOptions): Promise<{ blob: Blob; filename: string }> {
  const json = JSON.stringify(store, null, 2);
  if (!options.recordings && !options.voice) {
    return { blob: new Blob([json], { type: "application/json" }), filename: `kwankii-backup-${stamp()}.json` };
  }
  const manifest: Manifest = { version: 1, recordings: [], voice: [], voices: options.voices ?? {} };
  const entries = [{ name: "backup.json", data: new Blob([json]) }];
  if (options.recordings) {
    for (const lesson of store.lessons) {
      const audio = await getAudio(lesson.id);
      if (!audio) continue;
      const file = `audio/recordings/${lesson.id}.webm`;
      entries.push({ name: file, data: audio.blob });
      manifest.recordings.push({ lessonId: lesson.id, file, durationMs: audio.durationMs, createdAt: audio.createdAt });
    }
  }
  if (options.voice) {
    (await listClips()).forEach((clip, index) => {
      const file = `audio/voice/${String(index + 1).padStart(5, "0")}.mp3`;
      entries.push({ name: file, data: clip.blob });
      manifest.voice.push({ key: clip.key, file, lastUsed: clip.lastUsed });
    });
  }
  entries.push({ name: "manifest.json", data: new Blob([JSON.stringify(manifest, null, 2)]) });
  return { blob: await zipFormat.write(entries), filename: `kwankii-backup-${stamp()}.zip` };
}

function isManifest(value: unknown): value is Manifest {
  if (!value || typeof value !== "object") return false;
  const manifest = value as Partial<Manifest>;
  return (
    manifest.version === 1 &&
    Array.isArray(manifest.recordings) &&
    manifest.recordings.every((item) => typeof item?.lessonId === "string" && typeof item.file === "string" && Number.isFinite(item.durationMs) && typeof item.createdAt === "string") &&
    Array.isArray(manifest.voice) &&
    manifest.voice.every((item) => typeof item?.key === "string" && typeof item.file === "string" && Number.isFinite(item.lastUsed)) &&
    (manifest.voices === undefined || (typeof manifest.voices === "object" && manifest.voices !== null && Object.values(manifest.voices).every((value) => typeof value === "string")))
  );
}

/**
 * Reads a .json or .zip backup. Everything is checked first (JSON shape, manifest, every CRC), and the lessons
 * are only returned once the audio is stored. Any problem throws and no lesson is added.
 */
export async function importBackup(file: File, current: LessonStore): Promise<{ store: LessonStore; summary: ImportSummary }> {
  if (!(await looksLikeZip(file))) {
    const parsed: unknown = JSON.parse(await file.text());
    if (!isLessonStore(parsed)) throw new Error("invalid backup");
    const { store } = mergeImportWithIds(current, parsed);
    return { store, summary: { lessons: parsed.lessons.length, recordings: 0, skippedRecordings: 0, voice: 0, voices: {} } };
  }

  const archive = await zipFormat.read(file);
  await archive.verifyAll();
  if (!archive.has("backup.json")) throw new Error("backup.json is missing");
  const parsed: unknown = JSON.parse(await archive.text("backup.json"));
  if (!isLessonStore(parsed)) throw new Error("invalid backup");
  let manifest: Manifest = { version: 1, recordings: [], voice: [] };
  if (archive.has("manifest.json")) {
    const raw: unknown = JSON.parse(await archive.text("manifest.json"));
    if (!isManifest(raw)) throw new Error("invalid manifest");
    manifest = raw;
  }
  if ([...manifest.recordings, ...manifest.voice].some((item) => !archive.has(item.file))) throw new Error("manifest lists a missing file");

  const { store, newIds } = mergeImportWithIds(current, parsed);
  const summary: ImportSummary = { lessons: parsed.lessons.length, recordings: 0, skippedRecordings: 0, voice: 0, voices: manifest.voices ?? {} };
  const written: string[] = [];
  try {
    let used = await totalAudioBytes();
    for (const item of manifest.recordings) {
      const position = parsed.lessons.findIndex((lesson) => lesson.id === item.lessonId);
      if (position < 0) continue;
      const blob = await archive.blob(item.file);
      if (used + blob.size > MAX_TOTAL_BYTES) {
        summary.skippedRecordings += 1;
        continue;
      }
      await saveAudio({ lessonId: newIds[position], blob, durationMs: item.durationMs, createdAt: item.createdAt });
      written.push(newIds[position]);
      used += blob.size;
      summary.recordings += 1;
    }
    for (const item of manifest.voice) {
      await putClip(item.key, await archive.blob(item.file), item.lastUsed);
      summary.voice += 1;
    }
  } catch (error) {
    await Promise.all(written.map((id) => deleteAudio(id).catch(() => undefined)));
    throw error;
  }
  return { store, summary };
}

function lessonSlug(title: string): string {
  return title.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "lesson";
}
/** One-lesson export: JSON `LessonStore{version:1,lessons:[lesson]}` by default, or ZIP with its recording via buildBackup (no global voice cache). */
export async function buildLessonExport(lesson: Lesson, withRecording: boolean): Promise<{ blob: Blob; filename: string }> {
  const single: LessonStore = { version: 1, lessons: [lesson] };
  const base = lessonSlug(lesson.title);
  if (!withRecording) return { blob: new Blob([JSON.stringify(single, null, 2)], { type: "application/json" }), filename: `${base}.json` };
  const built = await buildBackup(single, { recordings: true, voice: false });
  return { blob: built.blob, filename: `${base}.zip` };
}

/**
 * Guided sentence-by-sentence tab-audio session (ADR 0163 B4, Q9).
 * Per-sentence blobs live ONLY in this in-memory session (never serialized);
 * at Save they are merged into the single lesson blob in audio-store and
 * clips become ranges in that merged blob.
 */
export type SentenceBlob = { blob: Blob; durationMs: number };

export class GuidedTabAudioSession {
  focusedIndex = 0;
  private blobs = new Map<number, SentenceBlob>();
  private readonly count: number;
  constructor(count: number) { this.count = count; }
  focus(index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.count) return false;
    this.focusedIndex = index; return true;
  }
  get sentenceCount(): number { return this.count; }
  get(index: number): SentenceBlob | undefined { return this.blobs.get(index); }
  has(index: number): boolean { return this.blobs.has(index); }
  get size(): number { return this.blobs.size; }
  /** Store a finished take. A cancelled/failed take never calls this, so the prior take (if any) survives. */
  record(index: number, blob: Blob, durationMs: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.count) return false;
    this.blobs.set(index, { blob, durationMs: Math.max(0, Math.round(durationMs)) }); return true;
  }
  clear(): void { this.blobs.clear(); this.focusedIndex = 0; }
  /** Ordered entries for merge-at-save, in sentence order, skipping unrecorded sentences. */
  entries(): { index: number; blob: Blob; durationMs: number }[] {
    return [...this.blobs.entries()].sort((a, b) => a[0] - b[0]).map(([index, v]) => ({ index, ...v }));
  }
  nextUnrecorded(from = this.focusedIndex): number {
    for (let i = Math.max(0, from); i < this.count; i++) if (!this.blobs.has(i)) return i;
    return -1;
  }
}

/** Clip ranges of each recorded sentence inside the merged blob (sequential layout). */
export function planMergedClips(entries: { index: number; durationMs: number }[]): Map<number, { startMs: number; endMs: number }> {
  const out = new Map<number, { startMs: number; endMs: number }>();
  let at = 0;
  for (const e of entries) { out.set(e.index, { startMs: at, endMs: at + e.durationMs }); at += e.durationMs; }
  return out;
}

/** 16-bit PCM WAV encoder over channel data (pure; unit-testable without WebAudio). */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const ch = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytes = 44 + frames * ch * 2;
  const buf = new ArrayBuffer(bytes);
  const v = new DataView(buf);
  const wstr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wstr(0, "RIFF"); v.setUint32(4, bytes - 8, true); wstr(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  wstr(36, "data"); v.setUint32(40, frames * ch * 2, true);
  let o = 44;
  for (let f = 0; f < frames; f++) for (let c = 0; c < ch; c++) {
    const s = Math.max(-1, Math.min(1, channels[c]?.[f] ?? 0));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return new Blob([buf], { type: "audio/wav" });
}

/**
 * Merge per-sentence blobs into one lesson blob via WebAudio decode + offline
 * render + WAV encode. Throws when WebAudio is unavailable — callers must not
 * fake a merge; Save aborts the audio attach (clips/planning stay in session).
 */
export async function mergePerSentenceBlobs(entries: { blob: Blob }[]): Promise<Blob> {
  const AC = typeof AudioContext !== "undefined" ? AudioContext : (typeof window !== "undefined" ? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined);
  const Offline = typeof OfflineAudioContext !== "undefined" ? OfflineAudioContext : undefined;
  if (!AC || !Offline) throw new Error("merge-unavailable: WebAudio is not available in this browser");
  const ctx = new AC();
  try {
    const buffers: AudioBuffer[] = [];
    for (const e of entries) buffers.push(await ctx.decodeAudioData(await e.blob.arrayBuffer()));
    const sr = buffers[0]?.sampleRate ?? 44100;
    const total = buffers.reduce((s, b) => s + b.duration, 0);
    const offline = new Offline(1, Math.max(1, Math.ceil(total * sr)), sr);
    let at = 0;
    for (const b of buffers) { const src = offline.createBufferSource(); src.buffer = b; src.connect(offline.destination); src.start(at); at += b.duration; }
    const rendered = await offline.startRendering();
    return encodeWav([rendered.getChannelData(0)], sr);
  } finally { void ctx.close?.(); }
}

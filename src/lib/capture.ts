export const MAX_RECORDING_MS = 10 * 60 * 1000;

/** Asks the learner to share a browser tab with its audio, and returns only the audio track. */
export async function captureTabAudio(): Promise<MediaStreamTrack> {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("unsupported");
  // Chrome rejects an audio-only request, so ask for video and drop it.
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  stream.getVideoTracks().forEach((track) => track.stop());
  const [audio] = stream.getAudioTracks();
  if (!audio) throw new Error("no-audio");
  return audio;
}

/** Asks for the device microphone, for browsers that cannot capture a tab. */
export async function captureMicrophoneAudio(): Promise<MediaStreamTrack> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("microphone-unsupported");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const [audio] = stream.getAudioTracks();
  if (!audio) throw new Error("no-microphone");
  return audio;
}

export type FileSource = { track: MediaStreamTrack; durationMs: number; ended: Promise<void>; stop: () => void };

/** Plays an audio file silently into a track, in real time, so speech recognition can listen to it. */
export async function trackFromFile(file: File): Promise<FileSource> {
  const url = URL.createObjectURL(file);
  const element = new Audio(url);
  element.preload = "metadata";
  await new Promise<void>((resolve, reject) => {
    element.onloadedmetadata = () => resolve();
    element.onerror = () => reject(new Error("bad-file"));
  });
  const context = new AudioContext();
  const destination = context.createMediaStreamDestination();
  context.createMediaElementSource(element).connect(destination);
  const ended = new Promise<void>((resolve) => {
    element.onended = () => resolve();
  });
  const cleanup = () => {
    element.pause();
    URL.revokeObjectURL(url);
    void context.close();
  };
  await context.resume();
  await element.play();
  return {
    track: destination.stream.getAudioTracks()[0],
    durationMs: Number.isFinite(element.duration) ? element.duration * 1000 : 0,
    ended: ended.finally(cleanup),
    stop: cleanup,
  };
}

/** Records a track at a low bit rate that is enough for speech. */
export function recordTrack(track: MediaStreamTrack): { stop: () => Promise<Blob> } {
  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : undefined;
  const recorder = new MediaRecorder(new MediaStream([track]), { mimeType, audioBitsPerSecond: 32000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.start(1000);
  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
        if (recorder.state !== "inactive") recorder.stop();
        else resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
      }),
  };
}

export type MediaHandlers = { play: () => void; pause: () => void; previous: () => void; next: () => void };
export type MediaState = { title?: string; detail?: string; playing: boolean; handlers: MediaHandlers };

const SAMPLE_RATE = 8000;
const SECONDS = 10; // Chrome only shows media controls for media that lasts at least 5 seconds.

let silent: HTMLAudioElement | null = null;

/**
 * Speech synthesis is not media as far as Chrome is concerned, so no lock-screen controls appear for it.
 * A looping, practically silent clip gives Chrome a real media element to attach them to.
 */
function silentClip(): HTMLAudioElement {
  if (silent) return silent;
  const samples = SAMPLE_RATE * SECONDS;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples * 2, true);
  // One least-significant-bit of noise: inaudible, but not digital silence that a browser may treat as no audio.
  for (let index = 0; index < samples; index += 1) view.setInt16(44 + index * 2, index % 2, true);
  const element = new Audio(URL.createObjectURL(new Blob([buffer], { type: "audio/wav" })));
  element.loop = true;
  silent = element;
  return element;
}

const ACTIONS: (keyof MediaHandlers)[] = ["play", "pause", "previous", "next"];
const ACTION_NAMES: Record<keyof MediaHandlers, MediaSessionAction> = { play: "play", pause: "pause", previous: "previoustrack", next: "nexttrack" };

function setHandlers(handlers: MediaHandlers | null) {
  for (const key of ACTIONS) {
    try {
      navigator.mediaSession.setActionHandler(ACTION_NAMES[key], handlers ? handlers[key] : null);
    } catch (error) {
      console.error(`Media Session action ${ACTION_NAMES[key]} is not supported`, error);
    }
  }
}

/** Shows or hides the system media controls for the active lesson. Safe to call on every state change. */
export function syncMediaSession(state: MediaState) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  const session = navigator.mediaSession;
  if (!state.title) {
    session.metadata = null;
    session.playbackState = "none";
    setHandlers(null);
    silent?.pause();
    return;
  }
  session.metadata = new MediaMetadata({
    title: state.title,
    artist: state.detail ?? "",
    album: "KwanTalk",
    artwork: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  });
  setHandlers(state.handlers);
  session.playbackState = state.playing ? "playing" : "paused";
  const clip = silentClip();
  if (state.playing) clip.play().catch((error: unknown) => console.error("Could not start the media session clip", error));
  else clip.pause();
}

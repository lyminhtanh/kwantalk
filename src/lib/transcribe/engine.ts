/** A source of text from speech audio. The app depends on this interface, never on a concrete engine. */
export type Availability = "available" | "downloadable" | "unavailable";
/** One finished piece of speech. `atMs` is when it was finished, counted from the start of the recording. */
export type Segment = { text: string; atMs: number };

export type TranscribeOptions = {
  lang: string;
  /** Use the network service when on-device recognition is missing. Only true after the learner agreed. */
  allowNetwork: boolean;
  /** Play a non-microphone `track` (tab/file) through the speakers so the default microphone hears it. */
  playbackTrack?: boolean;
  /** ADR 0144: the ONE origin (performance.now()) the recorder/track started at. Segment atMs counts from here, never from a later start() after setup awaits. */
  startedAt?: number;
  onSegment: (segment: Segment) => void;
  onInterim?: (text: string) => void;
  onError?: (message: string) => void;
};

export interface TranscribeSession {
  /** Stops listening and resolves when the last result has been delivered. */
  stop(): Promise<void>;
}

export interface Transcriber {
  readonly id: string;
  readonly label: string;
  /** "available" means on-device works now; "downloadable" needs a language pack; "unavailable" means network only or nothing. */
  availability(lang: string): Promise<Availability>;
  supported(): boolean;
  install?(lang: string): Promise<boolean>;
  /** `track` is the audio to listen to. `null` means the microphone. */
  start(track: MediaStreamTrack | null, options: TranscribeOptions): TranscribeSession;
}

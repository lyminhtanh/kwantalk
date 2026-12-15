// R6 plain-language playback failures: map the real error thrown by the
// speech engines (browser TTS "speech failed: <code>", cloud-voice
// "cloud audio failed", fetch failures) to a plain kind the UI can name
// with a reason + next step, instead of one opaque "couldn't play" line.
import type { TKey } from "./i18n";

export type PlaybackFailKind = "network" | "audio" | "speech" | "generic";

export const PLAYBACK_FAIL_I18N_KEY: Record<PlaybackFailKind, TKey> = {
  network: "notice.playbackFailNetwork",
  audio: "notice.playbackFailAudio",
  speech: "notice.playbackFailSpeech",
  generic: "notice.playbackFail",
};

export function classifyPlaybackError(error: unknown, online: boolean): PlaybackFailKind {
  const message = (error instanceof Error ? error.message : String(error ?? "")).toLowerCase();
  if (/cancelled|canceled|abort/.test(message)) return "generic";
  // Browser TTS reports a network-bound voice as "speech failed: network".
  if (/speech failed:\s*network|network|failed to fetch|load failed|offline|fetch/.test(message)) return "network";
  if (/speech failed|speech timed out|synthesis|not-allowed|voice/.test(message) && !online) return "network";
  if (/speech failed|speech timed out|synthesis|not-allowed/.test(message)) return "speech";
  if (/cloud audio failed|audio|decode|notsupported|media.*error|^play/.test(message)) return online ? "audio" : "network";
  if (!online) return "network";
  return "generic";
}

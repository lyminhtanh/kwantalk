// System-feed audio key contract (JP Tutor adr-0002, KwanTalk ADR 0169):
// `tts:<lang>:<sha256-hex>` of the normalized sentence text.
export const isSystemAudioKey = (value: unknown, lang: "en" | "vi"): value is string =>
  typeof value === "string" && new RegExp(`^tts:${lang}:[0-9a-f]{64}$`).test(value);

export function parseSystemAudioKey(audioKey: string): { lang: "en" | "vi"; hash: string } | null {
  const match = /^tts:(en|vi):([0-9a-f]{64})$/.exec(audioKey);
  return match ? { lang: match[1] as "en" | "vi", hash: match[2] } : null;
}

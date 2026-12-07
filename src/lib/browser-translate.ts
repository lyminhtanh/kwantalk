export type TranslatorInstance = { translate(text: string): Promise<string>; destroy?: () => void };
type TranslatorConstructor = {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: { sourceLanguage: string; targetLanguage: string; monitor?: (monitor: EventTarget) => void }): Promise<TranslatorInstance>;
};
declare global {
  interface Window {
    Translator?: TranslatorConstructor;
  }
}

export type TranslatorAvailability = "available" | "downloadable" | "unavailable" | "unsupported";

/** The browser Translator API exists only in some browsers and needs a secure context. */
export function translatorApiPresent(): boolean {
  return typeof window !== "undefined" && Boolean(window.Translator);
}

export function translatorSecure(): boolean {
  return typeof window !== "undefined" && window.isSecureContext;
}

export async function translatorAvailability(source: string, target: string): Promise<TranslatorAvailability> {
  if (!translatorSecure() || !window.Translator || !source || source === target) return "unsupported";
  try {
    const value = await window.Translator.availability({ sourceLanguage: source, targetLanguage: target });
    return value === "available" || value === "downloadable" ? value : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Creates a translator for the pair. Creating one may download its language pack. */
export async function createBrowserTranslator(
  source: string,
  target: string,
  onDownloadProgress?: (loaded: number, total: number) => void,
): Promise<TranslatorInstance | null> {
  if (!translatorSecure() || !window.Translator || !source || source === target) return null;
  return window.Translator.create({
    sourceLanguage: source,
    targetLanguage: target,
    monitor: onDownloadProgress
      ? (monitor) => {
          monitor.addEventListener("downloadprogress", (event) => {
            const info = event as Event & { loaded?: number; total?: number };
            if (typeof info.loaded === "number" && typeof info.total === "number") onDownloadProgress(info.loaded, info.total);
          });
        }
      : undefined,
  });
}

/** Downloads (when needed) and releases a translator, leaving the pack on the device. */
export async function installTranslatorPack(
  source: string,
  target: string,
  onDownloadProgress?: (loaded: number, total: number) => void,
): Promise<boolean> {
  try {
    const translator = await createBrowserTranslator(source, target, onDownloadProgress);
    if (!translator) return false;
    translator.destroy?.();
    return (await translatorAvailability(source, target)) === "available";
  } catch {
    return false;
  }
}

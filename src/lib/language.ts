type Detection = { detectedLanguage: string; confidence: number };
type DetectorInstance = { detect(text: string): Promise<Detection[]>; destroy?: () => void };
type DetectorConstructor = {
  availability(): Promise<string>;
  create(): Promise<DetectorInstance>;
};
declare global {
  interface Window {
    LanguageDetector?: DetectorConstructor;
  }
}

const MIN_CHARS = 12;
const MIN_CONFIDENCE = 0.8;

/**
 * Returns the positions of texts the browser is fairly sure are not English.
 * It only runs when the detection model is already on the device, so it never starts a download.
 * Short texts are skipped because detection is unreliable for them.
 */
export async function findNonEnglish(texts: string[]): Promise<number[]> {
  if (typeof window === "undefined" || !window.LanguageDetector) return [];
  let detector: DetectorInstance | undefined;
  try {
    if ((await window.LanguageDetector.availability()) !== "available") return [];
    detector = await window.LanguageDetector.create();
    const flagged: number[] = [];
    for (let index = 0; index < texts.length; index += 1) {
      if (texts[index].trim().length < MIN_CHARS) continue;
      const [top] = await detector.detect(texts[index]);
      if (top && top.detectedLanguage !== "en" && top.confidence >= MIN_CONFIDENCE) flagged.push(index);
    }
    return flagged;
  } catch (error) {
    console.error("Language detection failed", error);
    return [];
  } finally {
    detector?.destroy?.();
  }
}

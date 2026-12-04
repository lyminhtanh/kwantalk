import { tokenize } from "../tokenize.ts";

/** True for a message that asks to be walked through the Cloudflare setup, such as "cài cloudflare từng bước". Plain questions go to the guide pages. */
export function wantsStepByStepSetup(text: string): boolean {
  const words = new Set(tokenize(text));
  const stepByStep = (words.has("tung") && words.has("buoc")) || (words.has("step") && words.has("by"));
  const aboutCloudflare = ["cloudflare", "worker", "cloud", "dam", "giong"].some((word) => words.has(word));
  return stepByStep && aboutCloudflare;
}

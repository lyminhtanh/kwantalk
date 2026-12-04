"use client";

import { useHoldAwake } from "@/lib/use-hold-awake";
import { useLessons } from "./providers";

/** Keeps the screen on while `active` is true, if the learner has not turned the setting off. */
export function useKeepAwake(active: boolean) {
  const { keepAwake } = useLessons();
  useHoldAwake(active && keepAwake);
}

"use client";

import { useEffect } from "react";
import { holdAwake } from "./wake-lock";

/** Keeps the screen on while `active` is true. Use useKeepAwake inside the app, where the learner's setting applies. */
export function useHoldAwake(active: boolean) {
  useEffect(() => {
    if (!active) return;
    return holdAwake();
  }, [active]);
}

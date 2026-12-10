// Trailing-edge debounce for persisting the lesson store (ADR 0064). Typing in the
// sentence editor changes the store on every keystroke; without this each keystroke
// serialized and wrote the whole library to IndexedDB. schedule() keeps only the
// latest value and resets the timer; flush() writes any pending value immediately
// (unmount / pagehide).

export type DebouncedSaver<T> = {
  schedule: (value: T) => void;
  flush: () => void;
  /** Like flush(), but hands the pending value to `save` instead of the default save. */
  flushWith: (save: (value: T) => void) => void;
  cancel: () => void;
  readonly pending: boolean;
};

export const STORE_SAVE_DEBOUNCE_MS = 400;

export function createDebouncedSaver<T>(
  save: (value: T) => void,
  delayMs: number = STORE_SAVE_DEBOUNCE_MS,
  timers: { setTimeout: (fn: () => void, ms: number) => unknown; clearTimeout: (id: unknown) => void } = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  },
): DebouncedSaver<T> {
  let timer: unknown = null;
  let latest: T | undefined;
  let hasPending = false;

  const clearTimer = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  };

  const saver: DebouncedSaver<T> = {
    schedule(value) {
      latest = value;
      hasPending = true;
      clearTimer();
      timer = timers.setTimeout(() => {
        timer = null;
        saver.flush();
      }, delayMs);
    },
    flush() {
      saver.flushWith(save);
    },
    flushWith(saveFn) {
      clearTimer();
      if (!hasPending) return;
      const value = latest as T;
      latest = undefined;
      hasPending = false;
      saveFn(value);
    },
    cancel() {
      clearTimer();
      latest = undefined;
      hasPending = false;
    },
    get pending() {
      return hasPending;
    },
  };
  return saver;
}

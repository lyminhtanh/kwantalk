// Keeps the screen on while the learner is studying (Screen Wake Lock API). Several parts of the app may ask at once,
// so one lock is shared and released when the last one lets go. Browsers drop the lock when the tab is hidden,
// so it is taken again when the tab is visible.

let holders = 0;
let sentinel: WakeLockSentinel | null = null;
let pending = false;

async function acquire() {
  if (typeof navigator === "undefined" || !("wakeLock" in navigator) || sentinel || pending) return;
  pending = true;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (holders === 0) {
      await lock.release();
    } else {
      sentinel = lock;
      lock.addEventListener("release", () => {
        if (sentinel === lock) sentinel = null;
      });
    }
  } catch (error) {
    // Low battery, or the browser refuses. Studying works the same without it.
    console.error("Could not keep the screen on", error);
  } finally {
    pending = false;
  }
}

async function release() {
  const lock = sentinel;
  sentinel = null;
  try {
    await lock?.release();
  } catch (error) {
    console.error("Could not release the screen lock", error);
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && holders > 0 && !sentinel) void acquire();
  });
}

/** Asks to keep the screen on. Call the returned function to let go. */
export function holdAwake(): () => void {
  holders += 1;
  if (holders === 1) void acquire();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holders -= 1;
    if (holders === 0) void release();
  };
}

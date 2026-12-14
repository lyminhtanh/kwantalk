/** Device-local "tour already seen" flag, same try/catch shape as the guide flow storage modules. */
export const PLAYER_TOUR_SEEN_KEY = "kwankii.playerTourSeen.v1";
/** One-shot replay request (chatbot chip / settings panel) picked up when the player stage next mounts. */
export const PLAYER_TOUR_REPLAY_KEY = "kwankii.playerTourReplay.v1";
/** Window event for the instant case where the stage is already mounted when replay is tapped. */
export const PLAYER_TOUR_REPLAY_EVENT = "kwankii:player-tour-replay";

export function tourSeen(): boolean {
  try {
    return window.localStorage.getItem(PLAYER_TOUR_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markTourSeen(): void {
  try {
    window.localStorage.setItem(PLAYER_TOUR_SEEN_KEY, "1");
  } catch {
    /* the tour simply shows again next time */
  }
}

export function requestTourReplay(): void {
  try {
    window.localStorage.setItem(PLAYER_TOUR_REPLAY_KEY, "1");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(PLAYER_TOUR_REPLAY_EVENT));
}

/** Consume a pending replay request; true exactly once per request. */
export function consumeTourReplay(): boolean {
  try {
    if (window.localStorage.getItem(PLAYER_TOUR_REPLAY_KEY) !== "1") return false;
    window.localStorage.removeItem(PLAYER_TOUR_REPLAY_KEY);
    return true;
  } catch {
    return false;
  }
}

import type { DriveEvent } from "./drive-flow.ts";

/** When a sync run was asked for (ADR 0036): right after the Google grant, by hand from the card, or at end of day. The package never schedules; the host engine owns the triggers. */
export type SyncTrigger = "grant" | "manual" | "eod";

/** Host seam for the Cloudflare choice: the host may open its setup flow; the package does not import it. */
export type OnChooseCloudflare = () => void;

/** Host seam the card renders through: busy state plus event dispatch, owned by guide-chat. */
export type CardHost = {
  busy: boolean;
  onEvent: (event: DriveEvent) => void;
  onChooseCloudflare?: OnChooseCloudflare;
};

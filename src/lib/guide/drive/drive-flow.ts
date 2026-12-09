import type { OnChooseCloudflare, SyncTrigger } from "./ports.ts";

export const DRIVE_STEPS = ["idle", "choose", "confirm", "working", "done", "failed"] as const;
export type DriveStep = (typeof DRIVE_STEPS)[number];

export type DriveState = {
  v: 1;
  step: DriveStep;
  enabled: boolean;
  email: string;
  viaCloudflare: boolean;
  error: string;
};

export type DriveEvent =
  | { type: "START" }
  | { type: "START_DRIVE" }
  | { type: "CHOOSE_DRIVE" }
  | { type: "CHOOSE_CLOUDFLARE" }
  | { type: "CONNECT" }
  | { type: "SYNC_NOW" }
  | { type: "RETRY" }
  | { type: "CANCEL" };

export type DriveServices = {
  configured: () => boolean;
  originSupported: () => boolean;
  active: () => { enabled: boolean; email: string };
  signIn: () => Promise<string>;
  enable: (email: string) => Promise<void>;
  syncNow: (trigger: SyncTrigger) => Promise<boolean>;
  onChooseCloudflare?: OnChooseCloudflare;
};

export const INITIAL_DRIVE: DriveState = { v: 1, step: "idle", enabled: false, email: "", viaCloudflare: false, error: "" };

async function connect(state: DriveState, services: DriveServices): Promise<DriveState> {
  if (!services.configured()) return { ...state, step: "failed", error: "Bản này chưa được cấu hình Google Drive." };
  if (!services.originSupported()) return { ...state, step: "failed", error: "Đăng nhập Google chỉ chạy trên domain chính của KwanTalk." };
  const working: DriveState = { ...state, step: "working", error: "" };
  try {
    const email = await services.signIn();
    await services.enable(email);
    // PO-D1: exactly one first sync after the grant; the card only reaches done when it succeeds. A sync failure keeps the token and backend, and retry only syncs again.
    const synced = await services.syncNow("grant");
    if (!synced) {
      return { ...working, step: "failed", enabled: true, email, viaCloudflare: false, error: "Đã đăng nhập nhưng đồng bộ lần đầu chưa xong. Kiểm tra mạng rồi thử lại — không cần đăng nhập lại." };
    }
    return { ...working, step: "done", enabled: true, email, viaCloudflare: false };
  } catch (error) {
    console.error("Drive sync flow failed", error);
    return { ...working, step: "failed", error: error instanceof Error ? error.message : "Không bật được đồng bộ Drive." };
  }
}

export async function runDrive(state: DriveState, event: DriveEvent, services: DriveServices): Promise<DriveState> {
  switch (event.type) {
    case "START":
      return { ...INITIAL_DRIVE, step: "choose", ...services.active() };
    case "START_DRIVE":
      return { ...INITIAL_DRIVE, step: "confirm", ...services.active() };
    case "CHOOSE_DRIVE":
      if (state.step !== "choose") return state;
      return { ...state, step: "confirm", viaCloudflare: false, error: "", ...services.active() };
    case "CHOOSE_CLOUDFLARE":
      if (state.step !== "choose") return state;
      services.onChooseCloudflare?.();
      return { ...state, step: "done", enabled: false, viaCloudflare: true, error: "" };
    case "CONNECT":
      if (state.step !== "confirm" && state.step !== "failed") return state;
      return connect(state, services);
    case "SYNC_NOW": {
      if (state.step !== "confirm" || !state.enabled) return state;
      const working: DriveState = { ...state, step: "working", error: "" };
      try {
        const synced = await services.syncNow("manual");
        if (!synced) return { ...working, step: "failed", error: "Đồng bộ chưa xong. Kiểm tra mạng rồi thử lại." };
        return { ...working, step: "done" };
      } catch (error) {
        console.error("Drive sync now failed", error);
        return { ...working, step: "failed", error: error instanceof Error ? error.message : "Đồng bộ chưa xong." };
      }
    }
    case "RETRY": {
      if (state.step !== "failed") return state;
      const active = services.active();
      // A grant that already succeeded (token and backend kept) retries with a sync only — no sign-in again.
      if (!active.enabled) return { ...state, step: "confirm", error: "", ...active };
      const working: DriveState = { ...state, step: "working", error: "", enabled: true, email: active.email || state.email, viaCloudflare: false };
      try {
        const synced = await services.syncNow("grant");
        if (!synced) return { ...working, step: "failed", error: "Đồng bộ chưa xong. Kiểm tra mạng rồi thử lại — không cần đăng nhập lại." };
        return { ...working, step: "done" };
      } catch (error) {
        console.error("Drive retry sync failed", error);
        return { ...working, step: "failed", error: error instanceof Error ? error.message : "Đồng bộ chưa xong." };
      }
    }
    case "CANCEL":
      return INITIAL_DRIVE;
  }
}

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
  syncNow: () => Promise<void>;
};

export const INITIAL_DRIVE: DriveState = { v: 1, step: "idle", enabled: false, email: "", viaCloudflare: false, error: "" };

async function connect(state: DriveState, services: DriveServices): Promise<DriveState> {
  if (!services.configured()) return { ...state, step: "failed", error: "Bản này chưa được cấu hình Google Drive." };
  if (!services.originSupported()) return { ...state, step: "failed", error: "Đăng nhập Google chỉ chạy trên domain chính của KwanTalk." };
  const working: DriveState = { ...state, step: "working", error: "" };
  try {
    const email = await services.signIn();
    await services.enable(email);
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
      return { ...state, step: "done", enabled: false, viaCloudflare: true, error: "" };
    case "CONNECT":
      if (state.step !== "confirm" && state.step !== "failed") return state;
      return connect(state, services);
    case "SYNC_NOW": {
      if (state.step !== "confirm" || !state.enabled) return state;
      const working: DriveState = { ...state, step: "working", error: "" };
      try {
        await services.syncNow();
        return { ...working, step: "done" };
      } catch (error) {
        console.error("Drive sync now failed", error);
        return { ...working, step: "failed", error: error instanceof Error ? error.message : "Đồng bộ chưa xong." };
      }
    }
    case "RETRY":
      if (state.step !== "failed") return state;
      return { ...state, step: "confirm", error: "", ...services.active() };
    case "CANCEL":
      return INITIAL_DRIVE;
  }
}

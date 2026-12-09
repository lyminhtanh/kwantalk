import { isDriveOriginSupported, isGoogleDriveConfigured, signInWithGoogle, getDriveToken } from "@/lib/drive/auth";
import { ensureDriveFolders } from "@/lib/drive/drive";
import { readSyncPreferences, writeSyncPreferences } from "@/lib/sync";
import type { DriveServices } from "./drive-flow.ts";
import type { OnChooseCloudflare, SyncTrigger } from "./ports.ts";

/** Browser adapter for the drive package (moved from guide-chat). Loaded only via the dynamic import in sendDrive, so drive/auth + drive/drive stay out of the guide-chat chunk. */
export function browserDriveServices(deps: {
  syncNow: (trigger: SyncTrigger) => Promise<boolean>;
  onChooseCloudflare?: OnChooseCloudflare;
}): DriveServices {
  return {
    configured: () => isGoogleDriveConfigured(),
    originSupported: () => isDriveOriginSupported(),
    active: () => {
      const prefs = readSyncPreferences();
      return { enabled: prefs.backend === "google-drive", email: prefs.driveEmail ?? "" };
    },
    signIn: async () => (await signInWithGoogle()).email,
    enable: async (email: string) => {
      const token = await getDriveToken();
      await ensureDriveFolders(token);
      writeSyncPreferences({ backend: "google-drive", audioEnabled: true, driveEmail: email });
    },
    syncNow: (trigger) => deps.syncNow(trigger),
    onChooseCloudflare: deps.onChooseCloudflare,
  };
}

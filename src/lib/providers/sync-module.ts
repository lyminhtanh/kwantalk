import { createDebouncedSaver, type DebouncedSaver } from "../debounced-store-save.ts";
export type SyncState = "off"|"idle"|"syncing"|"success"|"error";
export type SyncStatusLike = { state: SyncState; message: string; summary?: unknown; folderPermissionError?: boolean };
export const syncStatusSyncing = (): SyncStatusLike => ({ state:"syncing", message:"Đang đồng bộ bài học và tiến độ…" });
export const syncStatusSuccess = (summary: unknown, uploaded: number, downloaded: number): SyncStatusLike => ({ state:"success", message:`Đã đồng bộ · tải lên ${uploaded}, tải về ${downloaded}.`, summary: summary as never });
export const syncStatusError = (message: string, folderPermissionError=false): SyncStatusLike => ({ state:"error", message, folderPermissionError });
export const syncStatusOff = (): SyncStatusLike => ({ state:"off", message:"" });
/** Coalescing runner: concurrent syncNow calls share one in-flight run (ADR 0064 timing via debounced persist below). */
export function createSyncRunner<T>(run: () => Promise<{ok:boolean; value:T}>) {
  let inFlight: Promise<{ok:boolean; value:T}> | null = null;
  return { runOnce(): Promise<{ok:boolean; value:T}> { if (!inFlight) { inFlight = run().finally(()=>{inFlight=null;}); } return inFlight; }, get inFlight(){return inFlight!==null;} };
}
export function createDebouncedPersist<T>(save:(v:T)=>void, delayMs=400, timers?: Parameters<typeof createDebouncedSaver<T>>[2]) { return createDebouncedSaver<T>(save, delayMs, timers); }
export type { DebouncedSaver };

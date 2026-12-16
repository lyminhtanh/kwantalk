// Declarative Settings visibility (ADR 0037 predicates, ADR 0070/0071 search).
// Pure: no DOM, no React, no storage writes. Hidden never means deleted.
import { normalizeWorkerUrl } from "../speech/cloud.ts";

export type Backend = "off" | "cloudflare" | "google-drive" | "local-folder";
export type TierId = "learning" | "appearance" | "data" | "cloud" | "danger" | "footer";

export interface SettingsPrefs {
  cloud: { url: string; key: string; enabled: boolean };
  backend: Backend;
  feedSources: number;
  hasSnapshot: boolean;
  /** True on intermediary deploy hosts (pages.dev / github.io, ADR 0124). */
  isIntermediaryHost: boolean;
  speechSupported: boolean;
}

export interface BlockDef {
  id: string;
  tier: TierId;
  /** ADR 0037 visibility predicate over stored prefs; true = always-visible core. */
  predicate: (p: SettingsPrefs) => boolean;
  /** i18n keys whose rendered strings are searchable; plus literal keywords. */
  searchKeys: string[];
  keywords?: string[];
}

export function validWorker(p: SettingsPrefs): boolean {
  return normalizeWorkerUrl(p.cloud.url) !== "" && p.cloud.key !== "";
}

const always = () => true;

export const BLOCKS: BlockDef[] = [
  { id: "voice", tier: "learning", predicate: always, searchKeys: ["voice.enLabel", "voice.viLabel", "settings.voiceSub", "voice.preview"], keywords: ["voice giọng"] },
  { id: "speech-unsupported", tier: "learning", predicate: (p) => !p.speechSupported, searchKeys: ["notice.speechUnsupported", "notice.speechUnsupportedNext"] },
  { id: "keep-awake", tier: "learning", predicate: always, searchKeys: ["awake.label", "awake.subOn", "awake.subOff"] },
  { id: "original-first", tier: "learning", predicate: always, searchKeys: ["originalFirst.label", "originalFirst.sub"] },
  { id: "pomodoro", tier: "learning", predicate: always, searchKeys: [], keywords: ["pomodoro hẹn giờ học study timer"] },
  { id: "review", tier: "learning", predicate: always, searchKeys: ["settings.reviewHeading", "settings.reviewSub", "settings.startReview"] },
  { id: "session-size", tier: "learning", predicate: always, searchKeys: ["practice.sessionSizeLabel"] },
  { id: "limits-note", tier: "learning", predicate: always, searchKeys: ["settings.limitsNote1", "settings.limitsNote2", "settings.limitsNote3", "settings.limitsNote4", "settings.moreInfo"] },
  { id: "theme", tier: "appearance", predicate: always, searchKeys: ["settings.themeLabel", "theme.light", "theme.dark", "theme.contrast", "theme.system", "settings.appearance"] },
  { id: "language", tier: "appearance", predicate: always, searchKeys: ["settings.languageLabel"], keywords: ["tiếng việt english ngôn ngữ giao diện"] },
  { id: "pwa", tier: "appearance", predicate: always, searchKeys: ["settings.pwaTitle", "settings.installHint", "settings.pwaGuide"] },
  { id: "about", tier: "appearance", predicate: always, searchKeys: ["about.title", "about.settingsDesc"] },
  { id: "terms", tier: "appearance", predicate: always, searchKeys: ["terms.title", "terms.settingsDesc"] },
  { id: "feed", tier: "data", predicate: (p) => p.feedSources > 0, searchKeys: ["feed.remove"], keywords: ["feed jp tutor"] },
  // ADR 0037: Worker sync shows when backend is already cloudflare OR a valid
  // Worker exists while Drive is not active. The disabled not-connected CTA
  // branch that remains in the component is the same block (backend off /
  // local-folder without a valid Worker), so predicate admits it too.
  { id: "sync-worker", tier: "data", predicate: (p) => p.backend !== "google-drive", searchKeys: ["sync.toggle", "sync.audioToggle", "sync.audioSub", "sync.now", "sync.sub", "sync.descShow", "sync.off", "sync.waiting", "sync.missing"] },
  { id: "drive-sync", tier: "data", predicate: (p) => p.backend === "google-drive", searchKeys: ["sync.driveHeading", "sync.driveSub", "sync.audioToggle", "sync.driveAudioSub", "sync.now", "sync.driveRelogin", "sync.driveDisconnect"] },
  { id: "local-folder", tier: "data", predicate: (p) => p.isIntermediaryHost, searchKeys: ["sync.folderHeading", "sync.folderSub", "sync.folderPick", "sync.folderChange", "sync.folderChosen", "sync.folderNone", "sync.folderOff", "sync.folderRegrant", "sync.folderUnsupported"] },
  { id: "qr", tier: "data", predicate: validWorker, searchKeys: ["cf.qrTitle", "cf.qrHint", "cf.showQr", "cf.hideQr"] },
  { id: "backup", tier: "data", predicate: always, searchKeys: ["backup.heading", "backup.import", "backup.export", "backup.exportAll", "backup.withRecordings", "backup.withVoice"] },
  { id: "local-note", tier: "data", predicate: always, searchKeys: ["settings.localNote1", "settings.localNote2", "settings.moreInfo"] },
  // Owner decision 2026-12-16: Cloudflare card only with a valid Worker (ADR 0037).
  { id: "cloudflare", tier: "cloud", predicate: validWorker, searchKeys: ["cf.heading", "cf.notConnected", "cf.edit", "cf.collapse", "cf.intro", "cf.workerUrl", "cf.appKey", "cf.test", "cf.voiceHeading", "cf.voiceToggle", "cf.storeClips"] },
  { id: "clear-voice", tier: "danger", predicate: always, searchKeys: ["danger.clearTitle", "danger.clearDesc", "store.clear"] },
  { id: "snapshot", tier: "danger", predicate: (p) => p.hasSnapshot, searchKeys: ["sync.snapshotNote", "sync.restore"] },
  { id: "delete-worker", tier: "danger", predicate: validWorker, searchKeys: ["sync.deleteRemote", "danger.deleteButtonCloud"] },
  { id: "delete-drive", tier: "danger", predicate: (p) => p.backend === "google-drive", searchKeys: ["sync.driveDelete", "danger.deleteButtonDrive"] },
  { id: "app-footer", tier: "footer", predicate: always, searchKeys: ["settings.recentChangesTitle", "settings.appVersion"] },
];

export function normalizeSearch(text: string): string {
  return text.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
}

/** Ids visible for (prefs, query). `labels` maps i18n key -> rendered string. */
export function visibleBlocks(p: SettingsPrefs, query: string, labels: Record<string, string> = {}): string[] {
  const q = normalizeSearch(query.trim());
  const out: string[] = [];
  for (const b of BLOCKS) {
    if (!b.predicate(p)) continue;
    if (!q) { out.push(b.id); continue; }
    const hay = [...b.searchKeys.map((k) => labels[k] ?? ""), ...(b.keywords ?? [])].join(" ");
    if (normalizeSearch(hay).includes(q)) out.push(b.id);
  }
  return out;
}

export function visibleTiers(p: SettingsPrefs, query: string, labels: Record<string, string> = {}): TierId[] {
  const vis = new Set(visibleBlocks(p, query, labels));
  const tiers: TierId[] = [];
  for (const b of BLOCKS) if (vis.has(b.id) && !tiers.includes(b.tier)) tiers.push(b.tier);
  return tiers;
}

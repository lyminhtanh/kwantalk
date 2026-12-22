"use client";

import Link from "next/link";
import { connectDevice, linkedDevice } from "@/lib/lmt-voice";
import { ChangeEvent, useEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { FeedSource, readFeedLink, readSources, sourceIdFor, writeSources } from "@/lib/feeds";
import { makeCloudLink, readCloudLink } from "@/lib/cloud-link";
import { CLOUD_CONFIG_EVENT, CloudConfig, ENGINES, fetchCloudHealth, normalizeWorkerUrl, readCloudConfig, readCloudHealth, SPEECH_ENGINES_EVENT, VoiceInfo, writeCloudConfig, writeCloudHealth } from "@/lib/speech";
import { clearVoice, voiceStats } from "@/lib/voice-cache";
import { GUIDE_EVENT } from "../guide-chat";
import { PracticeSession } from "../practice";
import { SESSION_SIZES, type SessionSize } from "@/lib/review";
import { readPracticePrefs, writePracticePrefs } from "@/lib/practice-prefs";
import { applyTheme, readThemePref, applyAppearance, readAppearancePref, ThemePref, AppearanceMode } from "@/lib/theme";
import { t, tx, type TKey } from "@/lib/i18n";
import { APP_VERSION, RECENT_CHANGES, appVersionLine, formatChangeDate, groupRecentChanges } from "@/lib/build-info";
const RECENT_GROUP_LABEL = { new: "settings.recentChangesGroupNew", fix: "settings.recentChangesGroupFix", improvement: "settings.recentChangesGroupImprovement", other: "settings.recentChangesGroupOther" } as const;
import { useLessons } from "./../providers";
import { usePomodoroController } from "../pomodoro-host";
import type { PomodoroController } from "@/features/pomodoro/controller";
import { readPomodoroEnabled, writePomodoroEnabled } from "@/lib/features/pomodoro-config";
import type { ComponentType } from "react";
import { buildBackup, importBackup as readBackup } from "@/lib/backup";
import { mergeImport } from "@/lib/lessons";
import { deleteActiveSyncData, deleteRemoteSyncData, readFirstSyncSnapshot, readSyncPreferences, SYNC_PREFS_EVENT, SyncPreferences, writeSyncPreferences } from "@/lib/sync";
import { disconnectGoogle, isIntermediaryDeployHost, signInWithGoogle } from "@/lib/drive/auth";
import { SegmentedRadio } from "../segmented-radio";
import { BLOCKS, visibleBlocks, visibleTiers } from "@/lib/settings/visibility";
import { useDialogFocus } from "../use-dialog-focus";
import { confirmInApp } from "../confirm-dialog";
import dynamic from "next/dynamic";
const ConfirmHost = dynamic(() => import("../confirm-dialog").then((m) => m.ConfirmHost), { ssr: false });

const OPTIONS: { value: ThemePref; labelKey: TKey }[] = [
  { value: "light", labelKey: "theme.light" },
  { value: "dark", labelKey: "theme.dark" },
  { value: "contrast", labelKey: "theme.contrast" },
  { value: "system", labelKey: "theme.system" },
];

const APPEARANCE_OPTIONS: { value: AppearanceMode; labelKey: TKey }[] = [
  { value: "system", labelKey: "appearance.system" },
  { value: "contextual", labelKey: "appearance.contextual" },
  { value: "light", labelKey: "appearance.light" },
  { value: "dark", labelKey: "appearance.dark" },
  { value: "contrast", labelKey: "appearance.contrast" },
];

function VoicePicker({ lang, label, sample, cloudOn }: { lang: string; label: string; sample: string; cloudOn: boolean }) {
  const { voices, setVoice, speakText, uiLang, setNotice } = useLessons();
  const [groups, setGroups] = useState<{ engineId: string; voices: VoiceInfo[] }[]>([]);
  const [enginesTick, setEnginesTick] = useState(0);
  const key = lang.split("-")[0];
  const id = `voice-${key}`;

  useEffect(() => {
    const onEngines = () => setEnginesTick((tick) => tick + 1);
    window.addEventListener(SPEECH_ENGINES_EVENT, onEngines);
    return () => window.removeEventListener(SPEECH_ENGINES_EVENT, onEngines);
  }, []);

  useEffect(() => {
    let alive = true;
    void Promise.all(ENGINES.filter((engine) => engine.supports(lang)).map(async (engine) => ({ engineId: engine.id, voices: await engine.listVoices(lang) }))).then((result) => {
      if (alive) setGroups(result.filter((group) => group.voices.length > 0));
    });
    return () => {
      alive = false;
    };
  }, [lang, cloudOn, enginesTick]);

  const list = groups.flatMap((group) => group.voices);
  const saved = voices[key];
  const value = list.some((voice) => voice.id === saved) ? saved : "";
  const badge = value.startsWith("cloud:") ? t(uiLang, "voice.sourceCloud") : t(uiLang, "voice.sourceBrowser");

  return (
    <div className="setting-row voice-row">
      <span className="setting-row-icon" aria-hidden="true">♪</span>
      <label htmlFor={id}>{label}</label>
      <span className="voice-badge">{badge}</span>
      <select id={id} value={value} onChange={(event) => { setVoice(lang, event.target.value || undefined); setNotice(tx(uiLang, "settings.savedNamed", { what: label })); }}>
        <option value="">{t(uiLang, "voice.defaultBrowser")}</option>
        {groups.map((group) => (
          <optgroup key={group.engineId} label={t(uiLang, group.engineId === "cloud" ? "voice.cloudGroup" : "voice.browserGroup")}>
            {group.voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.id.startsWith("cloud:") ? `${voice.name.replace(/\s*\((?:đám mây|cloud)\)$/i, "")} (${t(uiLang, "voice.sourceCloud")})` : voice.name} ({voice.lang})</option>)}
          </optgroup>
        ))}
      </select>
      <button className="btn" onClick={() => void speakText(sample, lang).catch((error: unknown) => console.error("Voice preview failed", error))}>{t(uiLang, "voice.preview")}</button>
    </div>
  );
}

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

function SwitchState({ on, uiLang }: { on: boolean; uiLang: "vi" | "en" }) {
  return <span className="switch-state" aria-hidden="true">{on ? "✓ " : ""}{t(uiLang, on ? "settings.switchOn" : "settings.switchOff")}</span>;
}

function KeepAwakeSetting() {
  const { keepAwake, setKeepAwake, uiLang, setNotice } = useLessons();
  const [supported, setSupported] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability is only known on the client
    setSupported("wakeLock" in navigator);
  }, []);
  return (
    <>
      <div className="setting-row">
        <span className="setting-row-icon" aria-hidden="true">◐</span>
        <label htmlFor="keep-awake">{t(uiLang, "awake.label")}</label>
        <input id="keep-awake" className="switch-input" type="checkbox" role="switch" aria-checked={keepAwake} checked={keepAwake} disabled={!supported} onChange={(event) => { setKeepAwake(event.target.checked); setNotice(tx(uiLang, "settings.savedNamed", { what: t(uiLang, "awake.label") })); }} />
        <SwitchState on={keepAwake} uiLang={uiLang} />
      </div>
      <p className="section-sub">{supported ? t(uiLang, "awake.subOn") : t(uiLang, "awake.subOff")}</p>
    </>
  );
}

function OriginalFirstSetting() {
  const { originalFirst, setOriginalFirst, uiLang, setNotice } = useLessons();
  return (
    <>
      <div className="setting-row">
        <span className="setting-row-icon" aria-hidden="true">◎</span>
        <label htmlFor="original-first">{t(uiLang, "originalFirst.label")}</label>
        <input id="original-first" className="switch-input" type="checkbox" role="switch" aria-checked={originalFirst} checked={originalFirst} onChange={(event) => { setOriginalFirst(event.target.checked); setNotice(tx(uiLang, "settings.savedNamed", { what: t(uiLang, "originalFirst.label") })); }} />
        <SwitchState on={originalFirst} uiLang={uiLang} />
      </div>
      <p className="section-sub">{t(uiLang, "originalFirst.sub")}</p>
    </>
  );
}

function FeedSettings({ onSourcesChange, visible = true }: { onSourcesChange?: (n: number) => void; visible?: boolean }) {
  const [sources, setSources] = useState<FeedSource[]>([]);
  const { setNotice, uiLang } = useLessons();

  useEffect(() => {
    const current = readSources();
    // A link from the feed owner carries the address and token in the fragment. Ask, save, then erase it.
    if (window.location.hash.startsWith("#feed=")) {
      const link = readFeedLink(window.location.hash);
      window.history.replaceState(null, "", window.location.pathname);
      if (link) {
        const asked = link;
        void confirmInApp(tx(uiLang, "feed.confirmAdd", { host: new URL(asked.url).host })).then((ok) => {
          if (!ok) return;
          const id = sourceIdFor(asked.url);
          const next = [...readSources().filter((source) => source.id !== id), { id, name: "JP Tutor", url: asked.url, token: asked.token, items: [] }];
          writeSources(next);
          setSources(next);
          setNotice(t(uiLang, "feed.added"));
        });
      } else {
        setNotice(t(uiLang, "feed.badLink"));
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feed sources live in the browser and are read once on the client
    setSources(current);
    const onStorage = () => setSources(readSources());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [setNotice, uiLang]);

  useEffect(() => { onSourcesChange?.(sources.length); }, [sources, onSourcesChange]);
  if (!sources.length || !visible) return null;
  return (
    <>
      {sources.map((source) => (
        <div className="setting-row" key={source.id} data-testid="feed-setting">
          <span>{source.name} · {new URL(source.url).host}</span>
          <button className="btn danger" onClick={async () => {
            if (!(await confirmInApp(t(uiLang, "feed.removeConfirm"), true))) return;
            const next = sources.filter((value) => value.id !== source.id);
            writeSources(next);
            setSources(next);
          }}>{t(uiLang, "feed.remove")}</button>
        </div>
      ))}
    </>
  );
}

function useVoiceStats() {
  const [stats, setStats] = useState<{ count: number; bytes: number } | null>(null);

  useEffect(() => {
    let alive = true;
    const refresh = () => voiceStats().then((value) => {
      if (alive) setStats(value);
    }).catch((error: unknown) => console.error("Could not read the voice store", error));
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  return [stats, setStats] as const;
}

function ClearVoiceCacheDanger() {
  const [stats, setStats] = useVoiceStats();
  const { setNotice, uiLang } = useLessons();

  async function clear() {
    if (!(await confirmInApp(t(uiLang, "store.clearConfirm"), true))) return;
    try {
      await clearVoice();
      setStats({ count: 0, bytes: 0 });
      setNotice(t(uiLang, "store.cleared"));
    } catch (error) {
      console.error("Could not clear the voice cache", error);
      setNotice(t(uiLang, "store.clearFail"));
    }
  }

  return (
    <div className="setting-row stack-row">
      <div className="label-group">
        <span className="row-title">{t(uiLang, "danger.clearTitle")}</span>
        <span className="row-desc">{t(uiLang, "danger.clearDesc")}</span>
        <span className="danger-reassure" role="note">{t(uiLang, "danger.reassure")}</span>
        <span className="row-desc" data-testid="voice-store">{stats ? tx(uiLang, "store.status", { count: stats.count, mb: megabytes(stats.bytes) }) : t(uiLang, "store.reading")}</span>
      </div>
      <button className="btn danger danger-strong" disabled={!stats?.count} aria-disabled={!stats?.count} onClick={() => void clear()}>{t(uiLang, "store.clear")}</button>
      {!stats?.count && <span className="row-desc danger-disabled-note">{t(uiLang, "store.clearDisabled")}</span>}
    </div>
  );
}

function CloudflareSettings({ config, features, onChange, visible }: { config: CloudConfig; features: string[] | null; onChange: (config: CloudConfig, features: string[] | null) => void; visible: boolean }) {
  const { uiLang, setNotice } = useLessons();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let alive = true;
    const saved = readCloudConfig();
    // A link from another device's QR code carries the Worker in the fragment. Ask, save, then erase it.
    // This effect runs even while the card below renders nothing, so a first link still lands.
    const link = readCloudLink(window.location.hash);
    if (window.location.hash.startsWith("#cloud=")) {
      window.history.replaceState(null, "", window.location.pathname);
      if (link) {
        const asked = link;
        void confirmInApp(tx(uiLang, "cf.qrConfirm", { url: asked.url })).then((ok) => {
          if (!ok) return;
          const nextSaved = { ...readCloudConfig(), enabled: true, url: asked.url, key: asked.key };
          writeCloudConfig(nextSaved);
          onChange(nextSaved, readCloudHealth()?.features ?? null);
        });
      }
    }
    const known = readCloudHealth();
    onChange(saved, known ? known.features : null);
    if (!known && normalizeWorkerUrl(saved.url) && saved.key) {
      void fetchCloudHealth(saved).then((result) => {
        if (!alive || typeof result === "string") return;
        writeCloudHealth(saved.url, result.features);
        onChange(saved, result.features);
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  // Advanced CF setup stays collapsed by default (r2 N2: page length); the toggle row names the host/status.

  function update(next: CloudConfig) {
    const urlChanged = normalizeWorkerUrl(next.url) !== normalizeWorkerUrl(config.url);
    writeCloudConfig(next);
    onChange(next, urlChanged ? null : features);
    setNotice(tx(uiLang, "settings.savedNamed", { what: t(uiLang, "cf.heading") }));
  }

  async function test() {
    setBusy(true);
    setStatus("");
    const result = await fetchCloudHealth(config);
    if (typeof result === "string") {
      setStatus(result);
    } else {
      writeCloudHealth(config.url, result.features);
      onChange(config, result.features);
      setStatus(t(uiLang, "cf.connected"));
    }
    setBusy(false);
  }

  const canConnect = Boolean(normalizeWorkerUrl(config.url) && config.key);
  const voiceMissing = features !== null && !features.includes("tts");
  const host = normalizeWorkerUrl(config.url);
  // ADR 0037 + owner decision 2026-12-16: card only with a valid Worker; effects above ran, so #cloud= still lands while hidden.
  if (!visible) return null;


  return (
    <>
      <div className="section-head" id="settings-cloud"><h2>{t(uiLang, "settings.tierAdvanced")}</h2></div>
      <div className="settings-card">
      <div className="setting-row">
        <div className="label-group">
          <span className="row-title">{t(uiLang, "cf.heading")}</span>
          <span className="row-desc">{host || t(uiLang, "cf.notConnected")}</span>
        </div>
        <button className="btn" data-testid="cf-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? t(uiLang, "cf.collapse") : t(uiLang, "cf.edit")}</button>
      </div>
      {features && (
        <div className="cf-features">
          <p className="section-sub">{features.includes("tts") ? t(uiLang, "cf.featureVoiceReady") : t(uiLang, "cf.featureVoiceMissing")}</p>
          <p className="section-sub">{features.includes("sync") ? t(uiLang, "cf.featureSyncReady") : t(uiLang, "cf.featureSyncMissing")}</p>
        </div>
      )}
      {expanded && (
        <div className="cf-body">
          <p className="section-sub">{t(uiLang, "cf.intro")}</p>
          <p className="section-sub">
            <button className="link-btn" onClick={() => window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { query: "cài cloudflare từng bước" } }))}>{t(uiLang, "cf.guideLink")}</button>{" · "}
            <button className="link-btn" onClick={() => window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { query: "cài giọng đám mây" } }))}>{t(uiLang, "cf.askAssistant")}</button>
          </p>
          <div className="setting-row">
            <label htmlFor="cloud-url">{t(uiLang, "cf.workerUrl")}</label>
            <input id="cloud-url" className="input" inputMode="url" autoComplete="off" placeholder="https://kwankii-cloud-voice.<tên>.workers.dev" value={config.url} onChange={(event) => update({ ...config, url: event.target.value })} />
          </div>
          <p className="section-sub">{t(uiLang, "cf.workerUrlGloss")}</p>
          <div className="setting-row">
            <label htmlFor="cloud-key">{t(uiLang, "cf.appKey")}</label>
            <input id="cloud-key" className="input" type="password" autoComplete="off" value={config.key} onChange={(event) => update({ ...config, key: event.target.value })} />
          </div>
          <div className="setting-row">
            <button className="btn" disabled={busy || !canConnect} onClick={() => void test()}>{t(uiLang, "cf.test")}</button>
            {status && <span role="status">{status}</span>}
          </div>
          {!canConnect && <p className="hint">{t(uiLang, "cf.needConnection")}</p>}
          <h3>{t(uiLang, "cf.voiceHeading")}</h3>
          <p className="section-sub">{t(uiLang, "cf.voiceSub")}</p>
          <div className="setting-row">
            <label htmlFor="cloud-enabled">{t(uiLang, "cf.voiceToggle")}</label>
            <input id="cloud-enabled" className="switch-input" type="checkbox" role="switch" aria-checked={config.enabled} checked={config.enabled} disabled={!canConnect || voiceMissing} onChange={(event) => update({ ...config, enabled: event.target.checked })} />
            <SwitchState on={config.enabled} uiLang={uiLang} />
          </div>
          {voiceMissing && <p className="hint">{t(uiLang, "cf.voiceMissing")}</p>}
          <div className="setting-row">
            <label htmlFor="cloud-store">{t(uiLang, "cf.storeClips")}</label>
            <input id="cloud-store" className="switch-input" type="checkbox" role="switch" aria-checked={config.storeClips} checked={config.storeClips} onChange={(event) => update({ ...config, storeClips: event.target.checked })} />
            <SwitchState on={config.storeClips} uiLang={uiLang} />
          </div>
          <p className="section-sub">{t(uiLang, "cf.storeClipsSub")}</p>
        </div>
      )}
      </div>
    </>
  );
}

function SyncSettings({ config, features, prefs, onPrefsChange }: { config: CloudConfig; features: string[] | null; prefs: SyncPreferences; onPrefsChange: (next: SyncPreferences) => void }) {
  const { syncNow, syncStatus, uiLang } = useLessons();
  const [descOpen, setDescOpen] = useState(false);
  const canSync = Boolean(normalizeWorkerUrl(config.url) && config.key);
  const syncMissing = features !== null && !features.includes("sync");
  const counts = syncStatus.summary ? ` · ${tx(uiLang, "sync.counts", { up: syncStatus.summary.uploaded, down: syncStatus.summary.downloaded })}` : "";

  if (prefs.backend === "google-drive") return null;
  if (!canSync && prefs.backend !== "cloudflare") {
    return (
      <>
        <div className="setting-row">
          <div className="label-group"><span className="row-title">{t(uiLang, "sync.toggle")}</span></div>
          <input id="sync-enabled" className="switch-input" type="checkbox" role="switch" aria-checked={false} checked={false} disabled aria-label={t(uiLang, "sync.toggle")} />
        </div>
        <div className="setting-row">
          <button type="button" className="btn" data-testid="sync-desc-toggle" aria-expanded={descOpen} aria-controls="sync-desc" onClick={() => setDescOpen(!descOpen)}>{descOpen ? t(uiLang, "cf.collapse") : t(uiLang, "sync.descShow")}</button>
        </div>
        {descOpen && <p className="section-sub" id="sync-desc">{t(uiLang, "sync.sub")}</p>}
      </>
    );
  }

  return (
    <>
      <div className="setting-row">
        <button type="button" className="btn" data-testid="sync-desc-toggle" aria-expanded={descOpen} aria-controls="sync-desc" onClick={() => setDescOpen(!descOpen)}>{descOpen ? t(uiLang, "cf.collapse") : t(uiLang, "sync.descShow")}</button>
      </div>
      {descOpen && <p className="section-sub" id="sync-desc">{t(uiLang, "sync.sub")}</p>}
      {syncMissing && <p className="hint">{t(uiLang, "sync.missing")}</p>}
      <div className="setting-row">
        <label htmlFor="sync-enabled">{t(uiLang, "sync.toggle")}</label>
        <input id="sync-enabled" className="switch-input" type="checkbox" role="switch" aria-checked={prefs.backend === "cloudflare"} checked={prefs.backend === "cloudflare"} disabled={!canSync || syncMissing} onChange={(event) => onPrefsChange({ ...prefs, backend: event.target.checked ? "cloudflare" : "off", audioEnabled: event.target.checked && prefs.audioEnabled })} />
        <SwitchState on={prefs.backend === "cloudflare"} uiLang={uiLang} />
      </div>
      <div className="setting-row">
        <label htmlFor="sync-audio">{t(uiLang, "sync.audioToggle")}</label>
        <input id="sync-audio" className="switch-input" type="checkbox" role="switch" aria-checked={prefs.audioEnabled} checked={prefs.audioEnabled} disabled={prefs.backend !== "cloudflare"} onChange={(event) => onPrefsChange({ ...prefs, audioEnabled: event.target.checked })} />
        <SwitchState on={prefs.audioEnabled} uiLang={uiLang} />
      </div>
      <p className="section-sub">{t(uiLang, "sync.audioSub")}</p>
      <div className="setting-row">
        <span role="status">{prefs.backend === "cloudflare" ? `${syncStatus.message || t(uiLang, "sync.waiting")}${counts}` : t(uiLang, "sync.off")}</span>
        <button className="btn" disabled={prefs.backend !== "cloudflare" || syncStatus.state === "syncing"} onClick={() => void syncNow()}>{t(uiLang, "sync.now")}</button>
      </div>
    </>
  );
}

function DriveSyncSettings({ prefs, onPrefsChange }: { prefs: SyncPreferences; onPrefsChange: (next: SyncPreferences) => void }) {
  const { syncNow, syncStatus, setNotice, uiLang, syncDirty, eodPending } = useLessons();
  const [busy, setBusy] = useState(false);
  const active = prefs.backend === "google-drive";
  const counts = syncStatus.summary ? ` · ${tx(uiLang, "sync.counts", { up: syncStatus.summary.uploaded, down: syncStatus.summary.downloaded })}` : "";

  async function relogin() {
    setBusy(true);
    try {
      const { email } = await signInWithGoogle();
      onPrefsChange({ ...prefs, backend: "google-drive", driveEmail: email || prefs.driveEmail });
      await syncNow("grant");
    } catch (error) {
      console.error("Could not sign in to Google again", error);
      setNotice(error instanceof Error ? error.message : t(uiLang, "sync.driveReloginFail"));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await disconnectGoogle();
      onPrefsChange({ ...prefs, backend: "off" });
    } catch (error) {
      console.error("Could not disconnect Google Drive", error);
      setNotice(error instanceof Error ? error.message : t(uiLang, "sync.driveReloginFail"));
    } finally {
      setBusy(false);
    }
  }

  if (!active) return null;

  return (
    <>
      <div className="setting-row">
        <span className="row-title">{t(uiLang, "sync.driveHeading")}</span>
        <span className="voice-badge">{prefs.driveEmail || t(uiLang, "sync.driveAccount")}</span>
      </div>
      <p className="section-sub">{t(uiLang, "sync.driveSub")}</p>
      <div className="setting-row">
        <label htmlFor="sync-drive-audio">{t(uiLang, "sync.audioToggle")}</label>
        <input id="sync-drive-audio" className="switch-input" type="checkbox" role="switch" aria-checked={prefs.audioEnabled} checked={prefs.audioEnabled} onChange={(event) => onPrefsChange({ ...prefs, audioEnabled: event.target.checked })} />
      </div>
      <p className="section-sub">{t(uiLang, "sync.driveAudioSub")}</p>
      <div className="setting-row">
        <span role="status">{syncStatus.message || t(uiLang, "sync.waiting")}{counts}</span>
        <button className="btn" disabled={syncStatus.state === "syncing"} onClick={() => void syncNow()}>{t(uiLang, "sync.now")}</button>
      </div>
      {(syncDirty || eodPending) && <p className="section-sub" role="status">{t(uiLang, eodPending ? "sync.eodPending" : "sync.dirty")}</p>}
      {syncStatus.state === "error" && (
        <div className="setting-row">
          <span />
          <button type="button" className="btn primary" disabled={busy} onClick={() => void relogin()}>{t(uiLang, "sync.driveRelogin")}</button>
        </div>
      )}
      <div className="setting-row">
        <span />
        <button type="button" className="btn" disabled={busy} onClick={() => void disconnect()}>{t(uiLang, "sync.driveDisconnect")}</button>
      </div>
    </>
  );
}


function LocalFolderSyncSettings({ prefs, onPrefsChange }: { prefs: SyncPreferences; onPrefsChange: (next: SyncPreferences) => void }) {
  const { syncNow, syncStatus, setNotice, uiLang } = useLessons();
  const [busy, setBusy] = useState(false);
  const [folderName, setFolderName] = useState("");
  const active = prefs.backend === "local-folder";
  // Hostname/API support are client-only: reading them during the first render
  // made SSR (no window) differ from the client on intermediary hosts (#418).
  const [supported, setSupported] = useState(false);
  const [intermediary, setIntermediary] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only capability/host, known after mount
    setSupported("showDirectoryPicker" in window);
    setIntermediary(isIntermediaryDeployHost(window.location.hostname));
  }, []);
  const counts = syncStatus.summary ? ` \u00b7 ${tx(uiLang, "sync.counts", { up: syncStatus.summary.uploaded, down: syncStatus.summary.downloaded })}` : "";

  useEffect(() => {
    let cancelled = false;
    void import("@/lib/local-folder").then(({ loadFolderStore }) => loadFolderStore()).then((store) => { if (!cancelled) setFolderName(store?.dirName ?? ""); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [active]);

  async function choose() {
    setBusy(true);
    try {
      const { pickLocalFolder } = await import("@/lib/local-folder");
      const handle = await pickLocalFolder();
      setFolderName(handle.name);
      onPrefsChange({ ...prefs, backend: "local-folder", audioEnabled: false });
      await syncNow("grant");
    } catch (error) {
      if ((error as { name?: string })?.name !== "AbortError") {
        console.error("Could not choose the local sync folder", error);
        setNotice(error instanceof Error ? error.message : t(uiLang, "sync.folderNone"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const { clearFolderHandle } = await import("@/lib/local-folder");
      await clearFolderHandle();
      setFolderName("");
      onPrefsChange({ ...prefs, backend: "off", audioEnabled: false });
    } finally {
      setBusy(false);
    }
  }

  // ADR 0124: only intermediary deploy hosts (pages.dev / github.io) show this,
  // replacing the Google sign-in block that cannot run there.
  if (!intermediary) return null;

  return (
    <>
      <div className="setting-row">
        <span className="row-title">{t(uiLang, "sync.folderHeading")}</span>
        {folderName && <span className="voice-badge">{folderName}</span>}
      </div>
      <p className="section-sub">{t(uiLang, "sync.folderSub")}</p>
      {!supported ? (
        <p className="hint">{t(uiLang, "sync.folderUnsupported")}</p>
      ) : (
        <>
          <div className="setting-row">
            <span role="status">{folderName ? tx(uiLang, "sync.folderChosen", { name: folderName }) : t(uiLang, "sync.folderNone")}</span>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void choose()}>{t(uiLang, folderName ? "sync.folderChange" : "sync.folderPick")}</button>
          </div>
          {active && (
            <>
              <div className="setting-row">
                <span role="status">{syncStatus.message || t(uiLang, "sync.waiting")}{counts}</span>
                <button type="button" className="btn" disabled={syncStatus.state === "syncing"} onClick={() => void syncNow("grant")}>{t(uiLang, "sync.now")}</button>
              </div>
              {syncStatus.folderPermissionError && (
                <div className="setting-row">
                  <span />
                  <button type="button" className="btn primary" disabled={busy || syncStatus.state === "syncing"} onClick={() => void syncNow("grant")}>{t(uiLang, "sync.folderRegrant")}</button>
                </div>
              )}
              <div className="setting-row">
                <span />
                <button type="button" className="btn" disabled={busy} onClick={() => void turnOff()}>{t(uiLang, "sync.folderOff")}</button>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function QrSettings({ config }: { config: CloudConfig }) {
  const { setNotice, uiLang } = useLessons();
  const [qr, setQr] = useState("");

  useEffect(() => {
    if (!qr) return;
    const timer = window.setTimeout(() => setQr(""), 60_000);
    return () => window.clearTimeout(timer);
  }, [qr]);

  function showQr() {
    const url = normalizeWorkerUrl(config.url);
    if (!url || !config.key) return setNotice(t(uiLang, "cf.enterFirst"));
    setQr(renderSVG(makeCloudLink(window.location.origin, url, config.key), { pixelSize: 6, whiteColor: "#ffffff", blackColor: "#000000" }));
  }

  if (!normalizeWorkerUrl(config.url) || !config.key) return null;

  return (
    <>
      <div className="setting-row stack-row">
        <div className="label-group">
          <span className="row-title">{t(uiLang, "cf.qrTitle")}</span>
          <span className="row-desc">{t(uiLang, "cf.qrHint")}</span>
        </div>
        {qr
          ? <button className="btn" onClick={() => setQr("")}>{t(uiLang, "cf.hideQr")}</button>
          : <button className="btn" onClick={showQr}>{t(uiLang, "cf.showQr")}</button>}
      </div>
      {qr && (
        <div className="qr-box" data-testid="cloud-qr">
          <div className="qr-image" role="img" aria-label={t(uiLang, "cf.qrAria")} dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
      )}
    </>
  );
}

function RestoreSnapshotSetting({ onHasSnapshot, visible = true }: { onHasSnapshot?: (v: boolean) => void; visible?: boolean }) {
  const { setStore, setNotice, syncStatus, uiLang } = useLessons();
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const snapshotBackend = () => readSyncPreferences().backend === "google-drive" ? "google-drive" as const : "cloudflare" as const;

  useEffect(() => {
    void readFirstSyncSnapshot(snapshotBackend()).then((snapshot) => setHasSnapshot(Boolean(snapshot)))
      .catch((error: unknown) => console.error("Could not read the first-sync snapshot", error));
  }, []);

  useEffect(() => {
    if (syncStatus.state !== "success") return;
    void readFirstSyncSnapshot(snapshotBackend()).then((snapshot) => setHasSnapshot(Boolean(snapshot)))
      .catch((error: unknown) => console.error("Could not refresh the first-sync snapshot", error));
  }, [syncStatus.state]);

  async function restoreSnapshot() {
    const snapshot = await readFirstSyncSnapshot(snapshotBackend());
    if (!snapshot) {
      setHasSnapshot(false);
      setNotice(t(uiLang, "sync.snapshotGone"));
      return;
    }
    if (!(await confirmInApp(t(uiLang, "sync.restoreConfirm")))) return;
    setStore((current) => mergeImport(current, snapshot));
    setNotice(t(uiLang, "sync.restored"));
  }

  useEffect(() => { onHasSnapshot?.(hasSnapshot); }, [hasSnapshot, onHasSnapshot]);
  if (!hasSnapshot || !visible) return null;
  return (
    <div className="setting-row">
      <span className="row-title">{t(uiLang, "sync.snapshotNote")}</span>
      <button className="btn" onClick={() => void restoreSnapshot()}>{t(uiLang, "sync.restore")}</button>
    </div>
  );
}

function DeleteRemoteSyncDanger({ config, onDeleted }: { config: CloudConfig; onDeleted: () => void }) {
  const { setNotice, uiLang } = useLessons();
  const [busy, setBusy] = useState(false);
  const canSync = Boolean(normalizeWorkerUrl(config.url) && config.key);

  async function deleteCloudCopy() {
    if (!(await confirmInApp(t(uiLang, "sync.deleteConfirm"), true))) return;
    setBusy(true);
    try {
      await deleteRemoteSyncData();
      onDeleted();
      setNotice(t(uiLang, "sync.deleted"));
    } catch (error) {
      console.error("Could not delete cloud sync data", error);
      setNotice(error instanceof Error ? tx(uiLang, "sync.deleteFail", { message: error.message }) : t(uiLang, "sync.deleteFailPlain"));
    } finally {
      setBusy(false);
    }
  }

  if (!canSync) return null;

  return (
    <div className="setting-row">
      <span className="row-title">{t(uiLang, "sync.deleteRemote")}</span>
      <button className="btn danger" disabled={!canSync || busy} onClick={() => void deleteCloudCopy()}>{t(uiLang, "danger.deleteButtonCloud")}</button>
    </div>
  );
}

function DeleteDriveSyncDanger({ prefs, onDeleted }: { prefs: SyncPreferences; onDeleted: () => void }) {
  const { setNotice, uiLang } = useLessons();
  const [busy, setBusy] = useState(false);
  if (prefs.backend !== "google-drive") return null;

  async function deleteDriveCopy() {
    if (!(await confirmInApp(t(uiLang, "sync.driveDeleteConfirm"), true))) return;
    setBusy(true);
    try {
      await deleteActiveSyncData();
      await disconnectGoogle();
      onDeleted();
      setNotice(t(uiLang, "sync.driveDeleted"));
    } catch (error) {
      console.error("Could not delete Drive sync data", error);
      setNotice(error instanceof Error ? tx(uiLang, "sync.driveDeleteFail", { message: error.message }) : t(uiLang, "sync.driveDeleteFailPlain"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="setting-row">
      <span className="row-title">{t(uiLang, "sync.driveDelete")}</span>
      <button className="btn danger" disabled={busy} onClick={() => void deleteDriveCopy()}>{t(uiLang, "danger.deleteButtonDrive")}</button>
    </div>
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function BackupSettings() {
  const { store, setStore, setNotice, voices, setVoice, uiLang } = useLessons();
  const importRef = useRef<HTMLInputElement>(null);
  const [withRecordings, setWithRecordings] = useState(false);
  const [withVoice, setWithVoice] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function exportAllBackup() {
    setExporting(true);
    try {
      const { blob, filename } = await buildBackup(store, { recordings: true, voice: false, voices });
      downloadBlob(blob, filename);
    } catch (error) {
      console.error("Could not build the backup", error);
      setNotice(t(uiLang, "backup.exportFail"));
    } finally {
      setExporting(false);
    }
  }

  async function exportBackup() {
    setExporting(true);
    try {
      const { blob, filename } = await buildBackup(store, { recordings: withRecordings, voice: withVoice, voices });
      downloadBlob(blob, filename);
    } catch (error) {
      console.error("Could not build the backup", error);
      setNotice(t(uiLang, "backup.exportFail"));
    } finally {
      setExporting(false);
    }
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const { store: merged, summary } = await readBackup(file, store);
      setStore(() => merged);
      // Take the other device's voice choice only where this device has none.
      for (const [lang, voiceId] of Object.entries(summary.voices)) if (!voices[lang]) setVoice(lang, voiceId);
      const audio = summary.recordings || summary.voice ? tx(uiLang, "backup.importedAudio", { recordings: summary.recordings, voice: summary.voice }) : "";
      const skipped = summary.skippedRecordings ? tx(uiLang, "backup.importedSkipped", { count: summary.skippedRecordings }) : "";
      setNotice(`${tx(uiLang, "backup.imported", { lessons: summary.lessons })}${audio}${skipped}`);
    } catch (error) {
      console.error("Could not import lesson backup", error);
      setNotice(t(uiLang, "backup.importFail"));
    } finally {
      event.target.value = "";
    }
  }

  return (
    <>
      <div className="setting-row">
        <div className="label-group"><span className="row-title"><span className="setting-row-icon" aria-hidden="true">↓</span>{t(uiLang, "backup.heading")}</span></div>
      </div>
      <div className="card-actions backup-actions">
        <button type="button" className="btn" onClick={() => importRef.current?.click()}>{t(uiLang, "backup.import")}</button>
        <button type="button" className="btn" disabled={!store.lessons.length || exporting} onClick={() => void exportBackup()}>{t(uiLang, "backup.export")}</button>
        <button type="button" className="btn primary" data-testid="backup-export-all" disabled={!store.lessons.length || exporting} onClick={() => void exportAllBackup()}>{t(uiLang, "backup.exportAll")}</button>
        <input ref={importRef} data-testid="import-file" className="visually-hidden" type="file" accept="application/json,.json,application/zip,.zip" onChange={importBackup} />
      </div>
      <div className="backup-options">
        <label className="backup-check"><input type="checkbox" checked={withRecordings} onChange={(event) => setWithRecordings(event.target.checked)} /> {t(uiLang, "backup.withRecordings")}</label>
        <label className="backup-check"><input type="checkbox" checked={withVoice} onChange={(event) => setWithVoice(event.target.checked)} /> {t(uiLang, "backup.withVoice")}</label>
        <p className="hint">{t(uiLang, "backup.exportAllHint")}</p>
        {!store.lessons.length && <p className="hint">{t(uiLang, "library.empty")}</p>}
        <details className="settings-more"><summary>{t(uiLang, "settings.moreInfo")}</summary><p className="hint">{withRecordings || withVoice ? t(uiLang, "backup.hintZip") : t(uiLang, "backup.hintJson")} {t(uiLang, "backup.hintBoth")}</p></details>
      </div>
    </>
  );
}


function PomodoroSettings() {
  const { uiLang, setNotice } = useLessons();
  const [on, setOn] = useState(false);
  const controller = usePomodoroController();
  const [Panel, setPanel] = useState<ComponentType<{ lang: "vi" | "en"; controller?: PomodoroController }> | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved toggle once on the client
    setOn(readPomodoroEnabled());
  }, []);

  // The app-level host (pomodoro-host) owns the controller + chunk load;
  // Settings only flips `enabled` and renders the shared panel.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hide panel when off or host not ready
    if (!on || !controller) { setPanel(null); return; }
    let alive = true;
    void import("../../features/pomodoro").then(async (mod) => {
      if (!alive) return;
      const pkg = mod as unknown as { createPanel: (ports: unknown) => ComponentType<{ lang: "vi" | "en"; controller?: PomodoroController }> };
      setPanel(() => pkg.createPanel({} as never));
    });
    return () => { alive = false; };
  }, [on, controller]);

  return (
    <>
      <div className="setting-row">
        <span className="setting-row-icon" aria-hidden="true">◷</span>
        <div className="label-group">
          <label htmlFor="pomodoro-enabled">{uiLang === "vi" ? "Pomodoro (hẹn giờ học)" : "Pomodoro (study timer)"}</label>
          <span className="row-desc">{uiLang === "vi" ? "Pomodoro là hẹn giờ học theo đoạn ngắn, nghỉ giữa các đoạn. Mặc định tắt; chưa bật thì chưa tải phần này về máy." : "Pomodoro is a study timer in short bursts with breaks. Off by default; nothing downloads until you turn it on."}</span>
        </div>
        <input id="pomodoro-enabled" className="switch-input" type="checkbox" role="switch" aria-checked={on} checked={on} onChange={(e) => { const next = e.target.checked; setOn(next); writePomodoroEnabled(next); setNotice(tx(uiLang, "settings.savedNamed", { what: uiLang === "vi" ? "Pomodoro (hẹn giờ học theo đoạn ngắn)" : "Pomodoro (short study timer)" })); }} />
        <SwitchState on={on} uiLang={uiLang} />
      </div>
      {on && Panel && controller && <Panel lang={uiLang} controller={controller} />}
    </>
  );
}


function EdgeConnection({ vi }: { vi: boolean }) {
  const [code, setCode] = useState("");
  const [device, setDevice] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const value = new URLSearchParams(location.hash.slice(1)).get("edge-voice");
    if (value) history.replaceState(history.state, "", location.pathname + location.search);
    queueMicrotask(() => {
      if (value) setCode(value);
      setDevice(linkedDevice()?.device ?? "");
    });
  }, []);
  if (failed) return <p role="alert">{vi ? "Hãy lấy link /edge-voice mới." : "Get a new /edge-voice link."}</p>;
  if (!code) return device ? <p>Edge Voice · {device}</p> : null;
  return <section>
    <p>{vi ? "Khi học hoặc tải bài, câu riêng tư có thể được gửi đến LMT và Microsoft Edge TTS." : "Practice and downloads can send private sentences to LMT and Microsoft Edge TTS."}</p>
    <button className="btn" onClick={async () => {
      setCode("");
      try {
        await connectDevice(code);
        setDevice(linkedDevice()?.device ?? "");
      } catch { setFailed(true); }
    }}>{vi ? "Kết nối Edge Voice" : "Connect Edge Voice"}</button>
    <button className="btn" onClick={() => setCode("")}>{vi ? "Hủy" : "Cancel"}</button>
  </section>;
}

export default function SettingsPage() {
  const { speechSupported, stopPlayback, uiLang, setUiLang, setNotice } = useLessons();
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [sessionSize, setSessionSize] = useState<SessionSize>(10);
  const [cloudConfig, setCloudConfig] = useState<CloudConfig>({ enabled: false, url: "", key: "", storeClips: true });
  const [cloudFeatures, setCloudFeatures] = useState<string[] | null>(null);
  const [syncPrefs, setSyncPrefs] = useState<SyncPreferences>({ backend: "off", audioEnabled: false });
  const [pwaOpen, setPwaOpen] = useState(false);
  const pwaDialogRef = useDialogFocus(pwaOpen, () => setPwaOpen(false));
  const [pref, setPref] = useState<ThemePref>("system");
  const [appearancePref, setAppearancePref] = useState<AppearanceMode>("system");
  const [searchQuery, setSearchQuery] = useState("");
  const [recentOpen, setRecentOpen] = useState(false);
  const recentDialogRef = useDialogFocus(recentOpen, () => setRecentOpen(false));
  const settingsRef = useRef<HTMLDivElement>(null);
  const [feedCount, setFeedCount] = useState(0);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [isIntermediaryHost, setIsIntermediaryHost] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only host, known after mount
  useEffect(() => { setIsIntermediaryHost(isIntermediaryDeployHost(window.location.hostname)); }, []);

  const labels: Record<string, string> = {};
  for (const b of BLOCKS) for (const k of b.searchKeys) labels[k] = t(uiLang, k as TKey);
  const visPrefs = { cloud: cloudConfig, backend: syncPrefs.backend, feedSources: feedCount, hasSnapshot, isIntermediaryHost, speechSupported };
  const visibleSet = new Set(visibleBlocks(visPrefs, searchQuery, labels));
  const tierSet = new Set(visibleTiers(visPrefs, searchQuery, labels));
  const show = (id: string) => visibleSet.has(id);

  const VOICE_LANGS = [
    { lang: "en-US", label: t(uiLang, "voice.enLabel"), sample: t(uiLang, "voice.enSample") },
    { lang: "vi-VN", label: t(uiLang, "voice.viLabel"), sample: t(uiLang, "voice.viSample") },
  ] as const;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved theme once on the client
    setPref(readThemePref());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved appearance once on the client
    setAppearancePref(readAppearancePref());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved practice size once on the client
    setSessionSize(readPracticePrefs().sessionSize);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync preferences live in the browser and are read once on the client
    setSyncPrefs(readSyncPreferences());
  }, []);

  useEffect(() => {
    const readSync = () => setSyncPrefs(readSyncPreferences());
    const readCloud = () => {
      setCloudConfig(readCloudConfig());
      setCloudFeatures(readCloudHealth()?.features ?? null);
    };
    const onStorage = () => {
      readSync();
      readCloud();
    };
    window.addEventListener(SYNC_PREFS_EVENT, readSync);
    window.addEventListener(CLOUD_CONFIG_EVENT, readCloud);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SYNC_PREFS_EVENT, readSync);
      window.removeEventListener(CLOUD_CONFIG_EVENT, readCloud);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    const ids = ["settings-learning", "settings-appearance", "settings-data", "settings-cloud", "settings-danger"];
    const links = new Map(ids.map((id) => [id, document.querySelector<HTMLAnchorElement>(`.settings-toc a[href="#${id}"]`)]));
    const mark = (id: string) => links.forEach((link, key) => { if (!link) return; if (key === id) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current"); });
    const observer = new IntersectionObserver((entries) => { entries.filter((e) => e.isIntersecting).forEach((e) => mark(e.target.id)); }, { rootMargin: "-40% 0px -55% 0px" });
    ids.forEach((id) => { const el = document.getElementById(id); if (el) observer.observe(el); });
    return () => observer.disconnect();
  }, []);

  // ADR 0174: remember where the learner was in this long page; restore on return
  // unless they arrived via a #settings-… section link.
  useEffect(() => {
    const KEY = "kwankii.settings-scroll.v1";
    if (!window.location.hash.startsWith("#settings-")) {
      const saved = Number(window.localStorage.getItem(KEY) ?? 0);
      if (saved > 0) requestAnimationFrame(() => window.scrollTo(0, saved));
    }
    let ticking = false;
    const save = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; try { window.localStorage.setItem(KEY, String(window.scrollY)); } catch { /* private mode */ } });
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, []);

  useEffect(() => {
    if (pref !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [pref]);



  function choose(value: ThemePref) {
    setPref(value);
    applyTheme(value);
    setNotice(tx(uiLang, "settings.savedNamed", { what: t(uiLang, "settings.themeLabel") }));
  }

  function chooseAppearance(value: AppearanceMode) {
    setAppearancePref(value);
    applyAppearance(value);
    setNotice(tx(uiLang, "settings.savedNamed", { what: t(uiLang, "settings.appearance") }));
  }

  function changeLanguage(next: "vi" | "en") {
    setUiLang(next);
    setNotice(tx(next, "settings.savedNamed", { what: t(next, "settings.languageLabel") }));
  }

  function updateSyncPrefs(next: SyncPreferences) {
    setSyncPrefs(next);
    writeSyncPreferences(next);
    setNotice(tx(uiLang, "settings.savedNamed", { what: uiLang === "vi" ? "đồng bộ bài và tiến độ" : "lesson & progress sync" }));
  }

  return (
    <>
      <ConfirmHost uiLang={uiLang} />
      <h1 className="page-title">{t(uiLang, "settings.title")}</h1>
      <EdgeConnection vi={uiLang === "vi"} />
      <label className="visually-hidden" htmlFor="settings-search">{t(uiLang, "settings.searchLabel")}</label>
      <input id="settings-search" data-testid="settings-search" className="settings-search input" type="search" autoComplete="off" placeholder={t(uiLang, "settings.searchPlaceholder")} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
      <nav className="settings-toc" aria-label={t(uiLang, "settings.title")}>
        <span className="settings-toc-label" data-testid="settings-frequent-label">{t(uiLang, "settings.frequentLabel")}</span>
        {show("cloudflare") && <a href="#settings-cloud" data-testid="settings-frequent-cloud">{t(uiLang, "cf.heading")}</a>}
        <a href="#settings-data" data-testid="settings-frequent-sync">{t(uiLang, "settings.tierData")}</a>
        <a href="#settings-learning">{t(uiLang, "settings.tierLearning")}</a>
        <a href="#settings-appearance">{t(uiLang, "settings.tierAppearance")}</a>
        <a href="#settings-danger">{t(uiLang, "settings.dangerTitle")}</a>
      </nav>
      <div ref={settingsRef}>
      {searchQuery.trim() && visibleSet.size === 0 && <div data-testid="settings-no-match" className="settings-no-match">
        <p className="section-sub">{t(uiLang, "settings.noMatch")}</p>
        <button type="button" data-testid="settings-reset-search" className="btn" onClick={() => setSearchQuery("")}>{t(uiLang, "settings.resetSearch")}</button>
      </div>}

      {tierSet.has("learning") && <div className="section-head" id="settings-learning"><div><h2><span className="setting-group-icon" aria-hidden="true">♪</span>{t(uiLang, "settings.tierLearning")}</h2><p className="section-group-sub">{t(uiLang, "settings.groupVoiceSub")}</p></div></div>}
      {tierSet.has("learning") && <div className="settings-card">
        {show("voice") && VOICE_LANGS.map((item) => <VoicePicker key={item.lang} {...item} cloudOn={cloudConfig.enabled} />)}
        {show("voice") && <p className="section-sub">{t(uiLang, "settings.voiceSub")}</p>}

        {show("keep-awake") && <KeepAwakeSetting />}
        {show("original-first") && <OriginalFirstSetting />}

        {show("pomodoro") && <PomodoroSettings />}

        {show("review") && <div className="setting-row">
          <div className="label-group">
            <span className="row-title">{t(uiLang, "settings.reviewHeading")}</span>
            <span className="row-desc">{tx(uiLang, "settings.reviewSub", { n: sessionSize })}</span>
          </div>
          <button type="button" className="btn" onClick={() => { stopPlayback(); setPracticeOpen(true); }}>{t(uiLang, "settings.startReview")}</button>
        </div>}
        {show("session-size") && <div className="setting-row">
          <span className="row-title">{t(uiLang, "practice.sessionSizeLabel")}</span>
          <SegmentedRadio className="chips segmented" label={t(uiLang, "practice.sessionSizeLabel")} value={String(sessionSize)} onChange={(value) => { const next = SESSION_SIZES.find((size) => String(size) === value); if (!next) return; setSessionSize(next); try { writePracticePrefs({ sessionSize: next }); setNotice(tx(uiLang, "settings.savedNamed", { what: t(uiLang, "practice.sessionSizeLabel") })); } catch { /* choice stays for this visit */ } }} options={SESSION_SIZES.map((size) => ({ value: String(size), label: tx(uiLang, "practice.sessionSizeOption", { n: size }) }))} />
        </div>}
        {practiceOpen && <PracticeSession onClose={() => setPracticeOpen(false)} />}
        {show("limits-note") && <details className="settings-more limits-note" data-testid="limits-note" open={Boolean(searchQuery.trim()) || undefined}><summary>{t(uiLang, "settings.moreInfo")}</summary>
          <p>{t(uiLang, "settings.limitsNote1")}</p>
          <p>{t(uiLang, "settings.limitsNote2")}</p>
          <p>{t(uiLang, "settings.limitsNote3")}</p>
          <p>{t(uiLang, "settings.limitsNote4")}</p>
          {show("speech-unsupported") && !speechSupported && <p>{t(uiLang, "notice.speechUnsupported")} {t(uiLang, "notice.speechUnsupportedNext")}</p>}
        </details>}
      </div>}

      {tierSet.has("appearance") && <div className="section-head" id="settings-appearance"><div><h2><span className="setting-group-icon" aria-hidden="true">◐</span>{t(uiLang, "settings.tierAppearance")}</h2><p className="section-group-sub">{t(uiLang, "settings.groupLookSub")}</p></div></div>}
      {tierSet.has("appearance") && <div className="settings-card">
        {show("theme") && <div className="setting-row">
          <span className="row-title">{t(uiLang, "settings.themeLabel")}</span>
          <SegmentedRadio className="chips segmented theme-segmented" label={t(uiLang, "settings.themeLabel")} value={pref} onChange={choose} options={OPTIONS.map((option) => ({ value: option.value, label: t(uiLang, option.labelKey) }))} />
        </div>}
        {show("appearance-mode") && <div className="setting-row">
          <span className="row-title">{t(uiLang, "settings.appearance")}</span>
          <SegmentedRadio className="chunks segmented appearance-segmented" label={t(uiLang, "settings.appearance")} value={appearancePref} onChange={chooseAppearance} options={APPEARANCE_OPTIONS.map((option) => ({ value: option.value, label: t(uiLang, option.labelKey) }))} />
        </div>}
        {show("language") && <div className="setting-row">
          <span className="row-title">{t(uiLang, "settings.languageLabel")}</span>
          <SegmentedRadio className="chips segmented" label={t(uiLang, "settings.languageLabel")} value={uiLang} onChange={changeLanguage} options={[{ value: "vi", label: "Tiếng Việt" }, { value: "en", label: "English" }]} />
        </div>}
        {show("pwa") && <button type="button" className="setting-row setting-row-link settings-link-row settings-pwa-row" onClick={() => setPwaOpen(true)} aria-haspopup="dialog">
          <span className="label-group">
            <span className="row-title">{t(uiLang, "settings.pwaTitle")}</span>
            <span className="row-desc">{t(uiLang, "settings.installHint")}</span>
          </span>
          <span className="settings-link-action">{t(uiLang, "settings.pwaGuide")}<span aria-hidden="true">›</span></span>
        </button>}
        {show("about") && <Link className="setting-row setting-row-link settings-link-row" href="/about" aria-label={t(uiLang, "about.view")}>
          <div className="label-group">
            <span className="row-title">{t(uiLang, "about.title")}</span>
            <span className="row-desc">{t(uiLang, "about.settingsDesc")}</span>
          </div>
          <span className="settings-link-action">{t(uiLang, "about.view")}<span aria-hidden="true">›</span></span>
        </Link>}
        {show("terms") && <Link className="setting-row setting-row-link settings-link-row" href="/terms" aria-label={t(uiLang, "terms.view")}>
          <div className="label-group">
            <span className="row-title">{t(uiLang, "terms.title")}</span>
            <span className="row-desc">{t(uiLang, "terms.settingsDesc")}</span>
          </div>
          <span className="settings-link-action">{t(uiLang, "terms.view")}<span aria-hidden="true">›</span></span>
        </Link>}
      </div>}
      {pwaOpen && (
        <div className="modal-backdrop" data-testid="pwa-modal" onClick={() => setPwaOpen(false)}>
          <div ref={(el) => { pwaDialogRef.current = el; }} className="modal" role="dialog" aria-modal="true" aria-label={t(uiLang, "settings.pwaTitle")} onClick={(event) => event.stopPropagation()}>
            <div className="modal-head-row">
              <h3>{t(uiLang, "settings.pwaTitle")}</h3>
              <button type="button" className="btn modal-close-x" aria-label={t(uiLang, "settings.closeModal")} onClick={() => setPwaOpen(false)}>×</button>
            </div>
            <p>{t(uiLang, "settings.pwaAndroid")}</p>
            <p>{t(uiLang, "settings.pwaIos")}</p>
            <button type="button" className="btn primary" onClick={() => setPwaOpen(false)}>{t(uiLang, "settings.closeModal")}</button>
          </div>
        </div>
      )}

      {tierSet.has("data") && <div className="section-head" id="settings-data"><div><h2><span className="setting-group-icon" aria-hidden="true">☁</span>{t(uiLang, "settings.tierData")}</h2><p className="section-group-sub">{t(uiLang, "settings.groupDataSub")}</p></div></div>}
      {tierSet.has("data") && <div className="settings-card">
        <FeedSettings onSourcesChange={setFeedCount} visible={show("feed")} />

        {show("sync-worker") && <SyncSettings config={cloudConfig} features={cloudFeatures} prefs={syncPrefs} onPrefsChange={updateSyncPrefs} />}

        {show("drive-sync") && <DriveSyncSettings prefs={syncPrefs} onPrefsChange={updateSyncPrefs} />}
        {show("local-folder") && <LocalFolderSyncSettings prefs={syncPrefs} onPrefsChange={updateSyncPrefs} />}

        {show("qr") && <QrSettings config={cloudConfig} />}

        {show("backup") && <BackupSettings />}
        {show("local-note") && <details className="settings-more limits-note" open={Boolean(searchQuery.trim()) || undefined}><summary>{t(uiLang, "settings.moreInfo")}</summary>
          <p>{t(uiLang, "settings.localNote1")}</p>
          <p>{t(uiLang, "settings.localNote2")}</p>
        </details>}
      </div>}

      <CloudflareSettings config={cloudConfig} features={cloudFeatures} visible={show("cloudflare")} onChange={(config, features) => { setCloudConfig(config); setCloudFeatures(features); }} />

      {tierSet.has("danger") && <div className="section-head danger-head" id="settings-danger"><div><h2><span className="setting-group-icon" aria-hidden="true">⚠</span>{t(uiLang, "settings.dangerTitle")}</h2><p className="section-group-sub">{t(uiLang, "settings.groupDangerSub")}</p></div></div>}
      {tierSet.has("danger") && <div className="settings-card danger-card">
        {show("clear-voice") && <ClearVoiceCacheDanger />}
        <RestoreSnapshotSetting onHasSnapshot={setHasSnapshot} visible={show("snapshot")} />
        {show("delete-worker") && <DeleteRemoteSyncDanger config={cloudConfig} onDeleted={() => { if (syncPrefs.backend === "cloudflare") updateSyncPrefs({ backend: "off", audioEnabled: false }); }} />}
        {show("delete-drive") && <DeleteDriveSyncDanger prefs={syncPrefs} onDeleted={() => updateSyncPrefs({ backend: "off", audioEnabled: false })} />}
      </div>}

      {show("app-footer") && <div className="app-version-footer" data-testid="app-version-footer">
        <button type="button" className="app-version-line" data-testid="app-version-line" aria-haspopup="dialog" aria-expanded={recentOpen} onClick={() => setRecentOpen(true)}>
          {t(uiLang, "settings.recentChangesTitle")} · v{APP_VERSION}<span className="visually-hidden"> {t(uiLang, "settings.appVersion")}</span>
        </button>
      </div>}
      {recentOpen && (
        <div className="modal-backdrop" data-testid="recent-changes-modal" onClick={() => setRecentOpen(false)}>
          <div ref={(el) => { recentDialogRef.current = el; }} className="modal recent-changes-modal" role="dialog" aria-modal="true" aria-labelledby="recent-changes-title" onClick={(event) => event.stopPropagation()}>
            <h3 id="recent-changes-title">{t(uiLang, "settings.recentChangesTitle")}</h3>
            {RECENT_CHANGES.length ? (
              <div className="recent-changes-groups" data-testid="recent-changes-list">
                {groupRecentChanges(RECENT_CHANGES).map((g) => (
                  <section key={g.group} data-testid={`recent-changes-group-${g.group}`}>
                    <h4 className="recent-changes-group-title">{t(uiLang, RECENT_GROUP_LABEL[g.group])}</h4>
                    <ul className="recent-changes-list">
                      {g.items.map((c, i) => (
                        <li key={`${c.date}-${i}`}><span className="recent-changes-date">{formatChangeDate(c.date)}</span> {c.summary}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ) : (
              <p data-testid="recent-changes-empty">{t(uiLang, "settings.recentChangesEmpty")}</p>
            )}
            <div className="app-version-diag" data-testid="app-version-diag">
              <p>{appVersionLine()}</p>
              <button type="button" className="app-version-reload" onClick={() => window.location.reload()}>{t(uiLang, "settings.reloadPage")}</button>
            </div>
            <button type="button" className="btn primary" onClick={() => setRecentOpen(false)}>{t(uiLang, "settings.closeModal")}</button>
          </div>
        </div>
      )}
      </div>
    </>
  );
}

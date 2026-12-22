"use client";

import { createContext, lazy, ReactNode, Suspense, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Listening } from "@/lib/listen";
import { linkedDevice, lmtClip } from "@/lib/lmt-voice";
import { Attempt, scoreAttempt } from "@/lib/score";
import { createAttemptEngine, createDeadline } from "@/lib/attempt-engine";
import { useHoldAwake } from "@/lib/use-hold-awake";
import { syncMediaSession } from "@/lib/media-session";
import { deleteAudio } from "@/lib/audio-store";
import { downloadSyncedRecording, downloadSyncedVoiceClip, uploadSyncedAudio } from "@/lib/sync-audio";
import { FEATURES, getFeatureManifest } from "@/lib/features/registry";
import type { FeatureHandle, FeaturePorts } from "@/lib/features/ports";
import { clipKey, findClip, hasAnyClip, hasClip, hasVoiceStorage, putClip, storedSpeakers } from "@/lib/voice-cache";
import { isEodDue } from "@/lib/sync-core";
import { decideTrigger, initialTriggerState, type TriggerState } from "@/lib/sync-trigger";
import { isStoreDirtyForBackend, readSyncMeta, readSyncPreferences, SYNC_PREFS_EVENT, syncBackendActive, syncLessonStore, SyncPreferences, SyncQuotaError, SyncSummary } from "@/lib/sync";
import { flushDirectoryPending } from "@/lib/community-api";
import { hasSourceAudio, playBlobFullAwaitable, playClipAwaitable, stopSourceAudio } from "@/lib/source-audio";
import { getSystemClip, prefetchLessonSystemAudio, type SystemAudioRef } from "@/lib/system-audio";
import { CLOUD_CONFIG_EVENT, ENGINES, normalizeWorkerUrl, PrefetchResult, readCloudConfig, readVoicePrefs, registerEngine, speakChunksPinned, speakWithFallback, loadVoices, unregisterEngine, voiceKey, VoicePrefs, voiceOffered, writeVoicePrefs } from "@/lib/speech";
import { chunksForSpeech } from "@/lib/sentences";
import { loadLessonStore, saveLessonStore, stashPendingStore } from "@/lib/lessons-store";
import { createDebouncedSaver, type DebouncedSaver } from "@/lib/debounced-store-save";
import { parsePrefs, serializePrefs } from "@/lib/providers/preferences-module";
import { applyPatchLesson } from "@/lib/providers/store-module";
import { syncStatusError, syncStatusOff, syncStatusSuccess, syncStatusSyncing } from "@/lib/providers/sync-module";
import { createOnceNotifier } from "@/lib/providers/voice-module";
import { applyLatestTally, lessonLangPair, stepIsPracticeSentence, ttsLang, withAttempt, withGrade, type LangPair } from "@/lib/lessons";
import { formatQuotaReset, tx, type UiLang } from "@/lib/i18n";
import { AppearanceMode, applyAppearance } from "@/lib/theme";
import { classifyPlaybackError, PLAYBACK_FAIL_I18N_KEY } from "@/lib/playback-error";
import type { Availability } from "@/lib/transcribe";
import dynamic from "next/dynamic";
import { useDialogFocus } from "./use-dialog-focus";

const WebmcpConfirmDialog = lazy(() =>
  import("./webmcp-confirm").then((mod) => ({ default: mod.WebmcpConfirmDialog })),
);
import { buildSampleLesson, emptyStore, Lesson, LessonStore, type PracticeOrder, promptTextForPair, SAMPLE_LESSON_ID, SentencePair, snapPauseScale, stepsForPair, withoutSampleLesson } from "@/lib/lessons";

export type { PracticeOrder };

export type Playing = { kind: "lesson" | "difficult" | "pair" | "practice"; lessonId: string; pairIndex: number } | null;
export type Removed = { lessonId: string; pair: SentencePair; index: number };
type PlayItem = { pair: SentencePair; index: number; lessonId: string; langPair: LangPair };

export const RATES = [0.75, 1, 1.25] as const;

// ADR 0060: sleep timer presets. "sentence-end" parks the deadline at now so
// the boundary check after the current sentence stops playback; timed presets
// stop at the first sentence boundary at/after the deadline (never mid-sentence).
export type SleepTimerOption = "off" | "5" | "10" | "20" | "sentence-end";
export const SLEEP_TIMER_MS: Record<Exclude<SleepTimerOption, "off" | "sentence-end">, number> = { "5": 5 * 60_000, "10": 10 * 60_000, "20": 20 * 60_000 };
// Audit B (2026-12-14): 10s so slower readers can self-grade; UI shows the countdown.
export const GRADE_WINDOW_MS = 10000;
const SETTINGS_KEY = "kwankii.settings.v1";
const SAMPLE_DISMISSED_KEY = "kwankii.sampleDismissed.v1";
export type SpeakingMode = "off" | "local" | "network";
export type SpeakingPrompt = "unset" | "on" | "off";
export type AttemptView = { lessonId: string; pairIndex: number; result: Attempt };
export type MicFailure = { lessonId: string; pairIndex: number; kind: "denied" | "fail" };
export type Summary = { correct: number; total: number };
export type PlayPhase = "listen" | "speak" | "reveal";
export type PlaySession = { kind: "lesson" | "difficult" | "pair" | "practice"; items: { lessonId: string; pairId: string; index: number }[] };
export type PlayEnded = { ok: number; no: number; skipped: number; total: number; kind: "lesson" | "difficult" | "pair" | "practice"; lessonId: string; pairIndex: number; notOkRefs: { lessonId: string; pairId: string }[] };
export type SyncStatus = { state: "off" | "idle" | "syncing" | "success" | "error"; message: string; summary?: SyncSummary; folderPermissionError?: boolean };
export type SyncTrigger = "manual" | "grant" | "eod";

type Api = {
  store: LessonStore;
  hydrated: boolean;
  setStore: (updater: (current: LessonStore) => LessonStore) => void;
  patchLesson: (lessonId: string, patch: (lesson: Lesson) => Lesson) => void;
  notice: string;
  setNotice: (value: string) => void;
  removed: Removed | null;
  removePair: (lessonId: string, pairId: string) => void;
  undoRemove: () => void;
  removedAudio: { lessonId: string } | null;
  markAudioRemoved: (lessonId: string) => void;
  clearAudioRemoved: () => void;
  undoRemoveAudio: () => void;
  lastGrade: { lessonId: string; pairId: string; pairBefore: SentencePair; ok: boolean; now: number } | null;
  undoGrade: () => void;
  deleteLesson: (lesson: Lesson) => void;
  playing: Playing;
  playPhase: PlayPhase | null;
  /** ADR 0139: kind of the step currently playing, so vi-first can hide the English until the model/reveal step. */
  playStepKind: "prompt" | "model" | "reveal" | null;
  /** ADR 0131: the one deadline the speak ring counts down to; the mic window extends it live. */
  speakWindow: { startedAt: number; deadlineAt: number } | null;
  playEnded: PlayEnded | null;
  playSession: PlaySession | null;
  gradeCurrent: (ok: boolean) => void;
  stoppedGradeTarget: { lessonId: string; pairIndex: number } | null;
  gradeStoppedCurrent: (ok: boolean) => void;
  gradeHeld: boolean;
  gradeFrozen: { seconds: number; fraction: number } | null;
  gradeCycle: number;
  gradeWindow: { startedAt: number; deadlineAt: number } | null;
  holdGrade: () => void;
  resumeGrade: () => void;
  skipPause: () => void;
  replayCurrent: () => void;
  loopCurrent: boolean;
  loopScope: "sentence" | "list" | null;
  lastLoopScope: "sentence" | "list";
  setLoopScope: (scope: "sentence" | "list" | null) => void;
  sleepTimer: SleepTimerOption;
  sleepEndsAt: number | null;
  setSleepTimer: (option: SleepTimerOption) => void;
  activeId: string | null;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
  pauseScale: number;
  setPauseScale: (value: number) => void;
  practiceOrder: PracticeOrder;
  setPracticeOrder: (order: PracticeOrder) => void;
  showPromptText: boolean;
  setShowPromptText: (value: boolean) => void;
  promptVisible: boolean;
  promptText: string;
  uiLang: UiLang;
  setUiLang: (lang: UiLang) => void;
  appearanceMode: AppearanceMode;
  setAppearanceMode: (mode: AppearanceMode) => void;
  rate: number;
  setRate: (value: number) => void;
  speechSupported: boolean;
  keepAwake: boolean;
  setKeepAwake: (value: boolean) => void;
  originalFirst: boolean;
  setOriginalFirst: (value: boolean) => void;
  speaking: SpeakingMode;
  setSpeaking: (mode: SpeakingMode) => void;
  speakingPrompt: SpeakingPrompt;
  setSpeakingPrompt: (value: SpeakingPrompt) => void;
  difficultHintPairId: string | null;
  showDifficultHint: (pairId: string) => void;
  micFailure: MicFailure | null;
  retryMic: () => Promise<boolean>;
  attempt: AttemptView | null;
  summary: Summary | null;
  voices: VoicePrefs;
  setVoice: (lang: string, voiceId: string | undefined) => void;
  speakText: (text: string, lang: string, systemRef?: SystemAudioRef) => Promise<void>;
  prefetchVoiceClips: (sentences: string[], speakerId: string | undefined, onProgress: (done: number, total: number) => void, signal?: AbortSignal) => Promise<PrefetchResult>;
  playLesson: (lesson: Lesson, from?: number) => void;
  openLesson: (lesson: Lesson) => void;
  stopPlayback: () => void;
  closeActiveLesson: () => void;
  goTo: (index: number) => void;
  playOne: (lesson: Lesson, index: number) => void;
  playDifficult: () => void;
  playReviewItems: (items: { lessonId: string; pairId: string }[]) => void;
  syncStatus: SyncStatus;
  syncNow: (trigger?: SyncTrigger) => Promise<boolean>;
  syncBackend: SyncPreferences["backend"];
  syncDirty: boolean;
  eodPending: boolean;
};

const SpeakingPromptDialog = dynamic(() => import("./speaking-prompt-dialog").then((m) => m.SpeakingPromptDialog), { ssr: false });

const Ctx = createContext<Api | null>(null);

export function useLessons(): Api {
  const value = useContext(Ctx);
  if (!value) throw new Error("useLessons must be used inside LessonsProvider");
  return value;
}

function cancelSpeech() {
  for (const engine of ENGINES) engine.cancel();
}

export function LessonsProvider({ children }: { children: ReactNode }) {
  const [store, setStoreState] = useState<LessonStore>(emptyStore);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState("");
  const [difficultHintPairId, setDifficultHintPairId] = useState<string | null>(null);
  const showDifficultHint = useCallback((pairId: string) => setDifficultHintPairId(pairId), []);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [removedAudio, setRemovedAudio] = useState<{ lessonId: string } | null>(null);
  const [lastGrade, setLastGrade] = useState<{ lessonId: string; pairId: string; pairBefore: SentencePair; ok: boolean; now: number } | null>(null);
  const [playing, setPlaying] = useState<Playing>(null);
  const [, setRevealed] = useState(false);
  const [playPhase, setPlayPhase] = useState<PlayPhase | null>(null);
  const [playStepKind, setPlayStepKind] = useState<"prompt" | "model" | "reveal" | null>(null);
  const [speakWindow, setSpeakWindow] = useState<{ startedAt: number; deadlineAt: number } | null>(null);
  const [gradeHeld, setGradeHeld] = useState(false);
  const [gradeFrozen, setGradeFrozen] = useState<{ seconds: number; fraction: number } | null>(null);
  const [stoppedGradeTarget, setStoppedGradeTarget] = useState<{ lessonId: string; pairIndex: number } | null>(null);
  const [gradeCycle, setGradeCycle] = useState(0);
  const [gradeWindow, setGradeWindow] = useState<{ startedAt: number; deadlineAt: number } | null>(null);
  // ADR 0054: auto-loop of the current sentence (stage toggle). Loop state is
  // playback-local, never persisted; stopPlayback/goTo turn it off.
  // ADR 0168: active repeat scope (null = off, never persisted). The last
  // chosen scope IS persisted (settings blob) and only decides the menu
  // default/highlight; it never starts a loop by itself.
  const [loopScopeState, setLoopScopeState] = useState<"sentence" | "list" | null>(null);
  const loopScopeRef = useRef<"sentence" | "list" | null>(null);
  const [lastLoopScope, setLastLoopScopeState] = useState<"sentence" | "list">("sentence");
  const lastLoopScopeRef = useRef<"sentence" | "list">("sentence");
  const setLoopScope = useCallback((scope: "sentence" | "list" | null) => {
    loopScopeRef.current = scope;
    setLoopScopeState(scope);
    if (scope) { lastLoopScopeRef.current = scope; setLastLoopScopeState(scope); }
  }, []);
  const loopCurrent = loopScopeState !== null;
  // ADR 0060: sleep timer is playback-local, never persisted; stopPlayback and
  // natural end clear it. The ref mirror lets playPairs check the deadline at
  // sentence boundaries without re-subscribing the playback loop.
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerOption>("off");
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const sleepTimerRef = useRef<SleepTimerOption>("off");
  const sleepEndsAtRef = useRef<number | null>(null);
  const setSleepTimer = useCallback((option: SleepTimerOption) => {
    sleepTimerRef.current = option;
    setSleepTimerState(option);
    const endsAt = option === "off" ? null : option === "sentence-end" ? Date.now() : Date.now() + SLEEP_TIMER_MS[option];
    sleepEndsAtRef.current = endsAt;
    setSleepEndsAt(endsAt);
  }, []);
  const sleepExpired = useCallback(() => sleepTimerRef.current !== "off" && sleepEndsAtRef.current !== null && Date.now() >= sleepEndsAtRef.current, []);
  const [playEnded, setPlayEnded] = useState<PlayEnded | null>(null);
  const [playSession, setPlaySession] = useState<PlaySession | null>(null);
  const playSessionRef = useRef<PlaySession | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pauseScale, setPauseScale] = useState<number>(1.1);
  // ADR 0132: the product default is vi-first (hear Vietnamese, say English).
  // A stored en-first only wins when the user explicitly chose it
  // (practiceOrderExplicit); legacy settings without that flag are reverted
  // to the vi-first default instead of silently keeping en-first.
  const [practiceOrder, setPracticeOrderState] = useState<PracticeOrder>("vi-first");
  const [practiceOrderExplicit, setPracticeOrderExplicit] = useState(false);
  const setPracticeOrder = useCallback((value: PracticeOrder) => {
    setPracticeOrderExplicit(true);
    setPracticeOrderState(value);
  }, []);
  const [showPromptText, setShowPromptText] = useState(true);
  const [promptVisible, setPromptVisible] = useState(false);
  const [promptText, setPromptText] = useState("");
  const [speakVi, setSpeakVi] = useState(false);
  const [uiLang, setUiLang] = useState<UiLang>("vi");
  const [appearanceMode, setAppearanceModeState] = useState<AppearanceMode>("system");
  const [sampleSeeded, setSampleSeeded] = useState(false);
  const [rate, setRate] = useState<number>(1);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [voices, setVoices] = useState<VoicePrefs>({});
  const [speaking, setSpeaking] = useState<SpeakingMode>("off");
  const [speakingPrompt, setSpeakingPromptState] = useState<SpeakingPrompt>("unset");
  const speakingPromptRef = useRef<SpeakingPrompt>("unset");
  const setSpeakingPrompt = useCallback((value: SpeakingPrompt) => { speakingPromptRef.current = value; setSpeakingPromptState(value); }, []);
  const [speakingPromptAsk, setSpeakingPromptAsk] = useState<{ availability: Availability | "checking"; resolve: (on: boolean) => void } | null>(null);
  const speakingPromptResolveRef = useRef<((on: boolean) => void) | null>(null);
  const [keepAwake, setKeepAwake] = useState(true);
  const [originalFirst, setOriginalFirst] = useState(true);
  const [attempt, setAttempt] = useState<AttemptView | null>(null);
  const [micFailure, setMicFailure] = useState<MicFailure | null>(null);
  const micPrevMode = useRef<Exclude<SpeakingMode, "off">>("local");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ state: "off", message: "" });
  const [syncBackend, setSyncBackend] = useState<SyncPreferences["backend"]>("off");
  const [syncDirty, setSyncDirty] = useState(false);
  const [eodPending, setEodPending] = useState(false);
  const speakingRef = useRef<SpeakingMode>("off");
  const originalFirstRef = useRef(true);
  const clipFallbackNotifiedRef = useRef(false);
  const hasRecordingCacheRef = useRef(new Map<string, boolean>());
  const uiLangRef = useRef<UiLang>("vi");
  const appearanceRef = useRef<AppearanceMode>("system");

  useEffect(() => {
    uiLangRef.current = uiLang;
    appearanceRef.current = appearanceMode;
  }, [uiLang, appearanceMode]);
  const listening = useRef<Listening | null>(null);
  const gradeResolve = useRef<((ok: boolean | null) => void) | null>(null);
  const holdResolve = useRef<(() => void) | null>(null);
  const gradeResumeResolve = useRef<(() => void) | null>(null);
  // ADR 0171: latest spoken attempt for the current sentence, read when the
  // inline grade countdown expires with no manual tap.
  const lastAttemptRef = useRef<Attempt | null>(null);
  const pauseResolve = useRef<(() => void) | null>(null);
  const skipFlag = useRef(false);
  const gradeCounts = useRef({ ok: 0, no: 0, skipped: 0, notOkRefs: [] as { lessonId: string; pairId: string }[] });
  const replayRequested = useRef(false);
  const currentItem = useRef<PlayItem | null>(null);
  const sheetOpenRef = useRef(sheetOpen);
  const tally = useRef<Summary>({ correct: 0, total: 0 });
  const tallyByPair = useRef(new Map<string, boolean>());
  const replayPlayback = useRef<Promise<void> | null>(null);
  const syncDisabled = syncStatus.state === "off";
  const syncInProgress = useRef(false);
  const syncQueued = useRef(false);
  const syncNowRef = useRef<(trigger?: SyncTrigger) => Promise<boolean>>(async () => false);
  const lastSyncError = useRef("");
  const drivePendingRun = useRef(false);
  const driveRunPromise = useRef<Promise<boolean> | null>(null);
  const eodDueDuringRun = useRef(false);
  const eodPendingRef = useRef(false);
  const eodEvalTimer = useRef<number | null>(null);
  const eodEvalInFlight = useRef<Promise<void> | null>(null);
  const eodEvalQueued = useRef<"hydrate" | "foreground" | "store" | "interval" | "online" | null>(null);
  const triggerStateRef = useRef<TriggerState>({ ...initialTriggerState });
  const applyTrigger = useCallback((action: ReturnType<typeof decideTrigger>) => { triggerStateRef.current = action.state; if (action.state.eodPending !== eodPendingRef.current) { eodPendingRef.current = action.state.eodPending; setEodPending(action.state.eodPending); } return action; }, []);

  const runId = useRef(0);
  const storeRef = useRef(store);
  const playingRef = useRef<Playing>(null);
  const activeRef = useRef<string | null>(null);
  const scaleRef = useRef(pauseScale);
  const orderRef = useRef(practiceOrder);
  const showPromptRef = useRef(showPromptText);
  const speakViRef = useRef(speakVi);
  const rateRef = useRef(rate);
  const voicesRef = useRef<VoicePrefs>({});
  useEffect(() => {
    storeRef.current = store;
    playingRef.current = playing;
    activeRef.current = activeId;
    scaleRef.current = pauseScale;
    orderRef.current = practiceOrder;
    showPromptRef.current = showPromptText;
    speakViRef.current = speakVi;
    rateRef.current = rate;
    voicesRef.current = voices;
    speakingRef.current = speaking;
    originalFirstRef.current = originalFirst;
    sheetOpenRef.current = sheetOpen;
    appearanceRef.current = appearanceMode;
  });

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register(`${process.env.NEXT_PUBLIC_APP_BASE_PATH ?? ""}/sw.js`).catch((error: unknown) => {
        console.error("Service worker registration failed", error);
      });
      // Keep the offline copy in step with the latest deploy whenever the app opens with a network.
      if (navigator.onLine) navigator.serviceWorker.controller?.postMessage("refresh-shell");
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser capability is only known on the client
    setSpeechSupported("speechSynthesis" in window);
    setVoices(readVoicePrefs());
    (async () => {
      try {
        const settings = parsePrefs(localStorage.getItem(SETTINGS_KEY)) as { pauseScale?: number; rate?: number; speaking?: SpeakingMode; speakingPrompt?: SpeakingPrompt; keepAwake?: boolean; originalFirst?: boolean; practiceOrder?: PracticeOrder; practiceOrderExplicit?: boolean; speakVi?: boolean; uiLang?: UiLang; appearanceMode?: AppearanceMode; sampleSeeded?: boolean; showPromptText?: boolean; loopScope?: "sentence" | "list" };
        const lang = settings?.uiLang === "en" ? "en" : "vi";
        // Reads IndexedDB first; a legacy localStorage copy is migrated there once (ADR 0021).
        const loaded = await loadLessonStore();
        lastPersistedRef.current = loaded.store;
        let store0: LessonStore = loaded.store ?? emptyStore;
        if (loaded.invalid) setNotice(tx(lang, "notice.dataBad", {}));
        if (loaded.migrationFailed) setNotice(tx(lang, "notice.storageFull", {}));
        const sampleDismissed = localStorage.getItem(SAMPLE_DISMISSED_KEY) === "1";
        if (sampleDismissed) store0 = { ...store0, lessons: withoutSampleLesson(store0.lessons) };
        const hasSample = store0.lessons.some((lesson) => lesson.id === SAMPLE_LESSON_ID);
        if (settings?.loopScope === "list" || settings?.loopScope === "sentence") { lastLoopScopeRef.current = settings.loopScope; setLastLoopScopeState(settings.loopScope); }
        if (!settings?.sampleSeeded && !hasSample && !sampleDismissed) store0 = { ...store0, lessons: [buildSampleLesson(), ...store0.lessons] };
        setSampleSeeded(true);
        setStoreState(store0);
        if (settings?.pauseScale && settings.pauseScale >= 0.1 && settings.pauseScale <= 3) setPauseScale(snapPauseScale(settings.pauseScale));
        if (settings?.rate && (RATES as readonly number[]).includes(settings.rate)) setRate(settings.rate);
        if (settings?.keepAwake === false) setKeepAwake(false);
        if (settings?.originalFirst === false) { setOriginalFirst(false); originalFirstRef.current = false; }
        if (settings?.speaking === "local" || settings?.speaking === "network") setSpeaking(settings.speaking);
        if (settings?.speakingPrompt === "on" || settings?.speakingPrompt === "off") setSpeakingPrompt(settings.speakingPrompt);
        else if (settings?.speaking === "local" || settings?.speaking === "network") setSpeakingPrompt("on");
        if (settings?.practiceOrderExplicit === true) {
          setPracticeOrderExplicit(true);
          if (settings.practiceOrder === "en-first") setPracticeOrderState("en-first");
        }
        if (settings?.showPromptText === false) setShowPromptText(false);
        if (settings?.speakVi === true) setSpeakVi(true);
      if (settings?.uiLang === "en") {
        setUiLang("en");
        uiLangRef.current = "en";
      }
      if (settings?.appearanceMode && ["system", "contextual", "light", "dark", "contrast"].includes(settings.appearanceMode)) {
        setAppearanceModeState(settings.appearanceMode);
        appearanceRef.current = settings.appearanceMode;
      }
      } catch (error) {
        console.error("Could not read saved data", error);
        setNotice(tx(uiLangRef.current, "notice.loadFail", {}));
      }
      setHydrated(true);
    })();
    return () => {
      runId.current += 1;
      cancelSpeech();
    };
  }, [setSpeakingPrompt]);

  // Debounced store persistence (ADR 0064): editing a sentence changes the store per
  // keystroke, so writes are coalesced for 400 ms instead of writing the whole library
  // to IndexedDB on every key. flush() runs on unmount/pagehide (best effort, ADR 0064).
  // lastPersistedRef is the store content IndexedDB was last known to hold (load or last
  // successful save); the pagehide stash carries it as `base` (see stashPendingStore).
  const lastPersistedRef = useRef<LessonStore | null>(null);
  const storeSaverRef = useRef<DebouncedSaver<LessonStore> | null>(null);
  if (!storeSaverRef.current) {
    storeSaverRef.current = createDebouncedSaver<LessonStore>((value) => {
      void saveLessonStore(value)
        .then(() => {
          lastPersistedRef.current = value;
        })
        .catch((error: unknown) => {
          console.error("Could not save lessons", error);
          setNotice(tx(uiLangRef.current, "notice.storageFull", {}));
        });
    });
  }

  // A dismissed sample can be re-added by a sync merge; strip it again so it stays gone.
  useEffect(() => {
    if (!hydrated) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem(SAMPLE_DISMISSED_KEY) === "1"; } catch { /* storage unavailable: keep current lessons */ }
    if (!dismissed) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- strip a sync-resurrected sample once
    setStoreState((current) => {
      const lessons = withoutSampleLesson(current.lessons);
      return lessons.length === current.lessons.length ? current : { ...current, lessons };
    });
  }, [hydrated, store.lessons]);

  useEffect(() => {
    if (!hydrated) return;
    storeSaverRef.current?.schedule(store);
  }, [store, hydrated, syncDisabled]);

  useEffect(() => {
    const saver = storeSaverRef.current;
    // pagehide: an async IndexedDB write started here may be aborted by the unload, so
    // stash the pending store synchronously instead (ADR 0064). Unmount flushes async.
    const stash = () => saver?.flushWith((store) => stashPendingStore(store, lastPersistedRef.current));
    window.addEventListener("pagehide", stash);
    return () => {
      window.removeEventListener("pagehide", stash);
      saver?.flush();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SETTINGS_KEY, serializePrefs({ pauseScale, rate, speaking, speakingPrompt, keepAwake, originalFirst, practiceOrder, practiceOrderExplicit, speakVi, uiLang, appearanceMode, sampleSeeded, showPromptText, loopScope: lastLoopScope }));
    } catch (error) {
      console.error("Could not save settings", error);
    }
  }, [pauseScale, rate, speaking, speakingPrompt, keepAwake, originalFirst, practiceOrder, practiceOrderExplicit, speakVi, uiLang, appearanceMode, sampleSeeded, showPromptText, lastLoopScope, hydrated]);

  useEffect(() => {
    if (!notice) return;
    // A microphone-failure notice stays while the learner is still on the failed sentence, so it can be acted on.
    if (micFailure) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice, micFailure]);

  useEffect(() => {
    if (!difficultHintPairId) return;
    const timer = window.setTimeout(() => setDifficultHintPairId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [difficultHintPairId]);

  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => setRemoved(null), 8000);
    return () => window.clearTimeout(timer);
  }, [removed]);

  useEffect(() => {
    if (!lastGrade) return;
    const timer = window.setTimeout(() => setLastGrade(null), 5000);
    return () => window.clearTimeout(timer);
  }, [lastGrade]);

  useEffect(() => {
    if (!removedAudio) return;
    const timer = window.setTimeout(() => setRemovedAudio(null), 5000);
    return () => window.clearTimeout(timer);
  }, [removedAudio]);

  const fallbackGateRef = useRef<ReturnType<typeof createOnceNotifier> | null>(null);
  if (!fallbackGateRef.current) fallbackGateRef.current = createOnceNotifier(() => setNotice(tx(uiLangRef.current, "notice.cloudVoiceFail", {})));
  // ADR 0087: tell the learner the voice changed, once per fallback pair per session.
  const notifyFallback = useCallback(() => { fallbackGateRef.current?.notifyOnce(); }, []);

  const featureHandlesRef = useRef<Map<string, FeatureHandle>>(new Map());
  const featureLoadingRef = useRef<Map<string, Promise<FeatureHandle | null>>>(new Map());

  const buildFeaturePorts = useCallback(
    (): FeaturePorts => ({
      speech: {
        registerEngine: (engine) => registerEngine(engine),
        unregisterEngine: (engineId) => unregisterEngine(engineId),
      },
      config: {
        get: () => readCloudConfig(),
        voiceOffered: () => voiceOffered(readCloudConfig()),
        workerOrigin: () => normalizeWorkerUrl(readCloudConfig().url),
      },
      clipStore: {
        clipKey: (speaker, text) => clipKey(speaker, text),
        find: (text, speakers) => findClip(text, speakers),
        put: (key, blob) => putClip(key, blob),
        has: (key) => hasClip(key),
        hasStorage: () => hasVoiceStorage(),
        hasAny: () => hasAnyClip(),
        storedSpeakers: () => storedSpeakers(),
      },
      syncedClip: {
        fetchClip: (key) => downloadSyncedVoiceClip(key),
      },
      notify: (messageKey) => {
        if (messageKey === "notice.cloudVoiceFail") setNotice(tx(uiLangRef.current, "notice.cloudVoiceFail", {}));
      },
    }),
    [],
  );

  const ensureFeatureLoaded = useCallback(
    async (featureId: string): Promise<FeatureHandle | null> => {
      const loaded = featureHandlesRef.current.get(featureId);
      if (loaded) return loaded;
      const loading = featureLoadingRef.current.get(featureId);
      if (loading) return loading;
      const manifest = getFeatureManifest(featureId);
      if (!manifest) return null;
      const promise = (async () => {
        try {
          const mod = await manifest.loader();
          const handle = mod.create(buildFeaturePorts());
          featureHandlesRef.current.set(featureId, handle);
          return handle;
        } catch (error) {
          console.error("Could not load the cloud voice package", error);
          return null;
        }
      })();
      featureLoadingRef.current.set(featureId, promise);
      try {
        return await promise;
      } finally {
        featureLoadingRef.current.delete(featureId);
      }
    },
    [buildFeaturePorts],
  );

  const ensureEnabledFeatures = useCallback(async () => {
    for (const manifest of FEATURES) {
      if (await manifest.enabledWhen()) await ensureFeatureLoaded(manifest.id);
    }
  }, [ensureFeatureLoaded]);

  const disposeFeature = useCallback((featureId: string) => {
    const handle = featureHandlesRef.current.get(featureId);
    if (!handle) return;
    featureHandlesRef.current.delete(featureId);
    handle.dispose();
  }, []);

  const evaluateSeqRef = useRef(0);
  const evaluateFeatures = useCallback(async () => {
    const seq = ++evaluateSeqRef.current;
    for (const manifest of FEATURES) {
      const enabled = await manifest.enabledWhen();
      if (evaluateSeqRef.current !== seq) return;
      if (enabled) void ensureFeatureLoaded(manifest.id);
      else disposeFeature(manifest.id);
    }
  }, [ensureFeatureLoaded, disposeFeature]);

  useEffect(() => {
    void evaluateFeatures();
    const onCloudConfig = () => void evaluateFeatures();
    window.addEventListener(CLOUD_CONFIG_EVENT, onCloudConfig);
    return () => {
      window.removeEventListener(CLOUD_CONFIG_EVENT, onCloudConfig);
      for (const manifest of FEATURES) disposeFeature(manifest.id);
    };
  }, [evaluateFeatures, disposeFeature]);

  const prefetchVoiceClips = useCallback(
    async (sentences: string[], speakerId: string | undefined, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<PrefetchResult> => {
      await ensureEnabledFeatures();
      const handle = featureHandlesRef.current.get("cloud-voice");
      if (!handle?.prefetchSentences) throw new Error("cloud voice storage is off");
      return handle.prefetchSentences(sentences, speakerId, onProgress, signal);
    },
    [ensureEnabledFeatures],
  );

  const setVoice = useCallback((lang: string, voiceId: string | undefined) => {
    setVoices((current) => {
      const next = { ...current };
      if (voiceId) next[voiceKey(lang)] = voiceId;
      else delete next[voiceKey(lang)];
      writeVoicePrefs(next);
      return next;
    });
  }, []);

  // ADR 0169 playback order for a sentence with a system key: stored voice-cache
  // clip, then the system mp3 (cached by content key after download), then the
  // engine chain (learner cloud voice for en, device voice last). Silent on failure.
  const tryPlayCachedOrSystem = useCallback(
    async (text: string, lang: string, systemRef: SystemAudioRef | undefined, stillRunning: () => boolean): Promise<boolean> => {
      try {
        if (hasVoiceStorage() && (await hasAnyClip())) {
          const speakers = await storedSpeakers().catch(() => [] as string[]);
          const cached = speakers.length ? await findClip(text, speakers).catch(() => undefined) : undefined;
          if (cached) {
            if (!stillRunning()) return true;
            await playBlobFullAwaitable(cached, rateRef.current).catch(() => undefined);
            return true;
          }
        }
      } catch { /* fall through to the system clip / engines */ }
      const local = await lmtClip(text, lang, true).catch(() => undefined);
      if (local && stillRunning()) {
        await playBlobFullAwaitable(local, rateRef.current);
        return true;
      }
      if (!systemRef?.audioKey) {
        if (!linkedDevice()) return false;
        const generated = await Promise.race([
          lmtClip(text, lang).catch(() => undefined),
          new Promise<undefined>(resolve => setTimeout(resolve, 3500)),
        ]);
        if (!stillRunning()) return true;
        if (!generated) return false;
        await playBlobFullAwaitable(generated, rateRef.current);
        return true;
      }
      const blob = await getSystemClip(systemRef).catch(() => undefined);
      if (!blob || !stillRunning()) return false;
      await playBlobFullAwaitable(blob, rateRef.current).catch(() => undefined);
      return true;
    },
    [],
  );

  const speakText = useCallback(
    async (text: string, lang: string, systemRef?: SystemAudioRef) => {
      await ensureEnabledFeatures();
      if (await tryPlayCachedOrSystem(text, lang, systemRef, () => true)) return;
      return speakWithFallback(ENGINES, text, { lang, rate: rateRef.current, voiceId: voicesRef.current[voiceKey(lang)] }, () => true, notifyFallback);
    },
    [ensureEnabledFeatures, notifyFallback, tryPlayCachedOrSystem],
  );

  const setStore = useCallback((updater: (current: LessonStore) => LessonStore) => setStoreState(updater), []);

  // ADR 0148 (WebMCP đợt 5): register the four external-tool cores on
  // document.modelContext when the browser exposes it (Chrome Origin Trial).
  // Dynamic import keeps the adapter out of the home chunk; absent
  // modelContext = no registration, no UI, no error.
  const [webmcpAsk, setWebmcpAsk] = useState<{ detail: string; resolve: (ok: boolean) => void } | null>(null);
  const webmcpRegisteredRef = useRef(false);
  useEffect(() => {
    if (!hydrated || webmcpRegisteredRef.current) return;
    const modelContext = (document as Document & { modelContext?: unknown }).modelContext;
    if (!modelContext || typeof (modelContext as { registerTool?: unknown }).registerTool !== "function") return;
    webmcpRegisteredRef.current = true;
    let abort: (() => void) | undefined;
    let cancelled = false;
    void import("@/lib/webmcp-tools")
      .then((mod) =>
        mod.registerWebMcpTools({
          modelContext: modelContext as Parameters<typeof mod.registerWebMcpTools>[0]["modelContext"],
          ports: { getStore: () => storeRef.current, setStore },
          confirm: ({ detail }) => new Promise<boolean>((resolve) => setWebmcpAsk({ detail, resolve })),
        }),
      )
      .then((registration) => {
        if (cancelled) registration.abort();
        else abort = registration.abort;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      abort?.();
      webmcpRegisteredRef.current = false;
    };
  }, [hydrated, setStore]);
  const answerWebmcp = useCallback((ok: boolean) => {
    setWebmcpAsk((ask) => {
      ask?.resolve(ok);
      return null;
    });
  }, []);
  const webmcpDialogRef = useDialogFocus(Boolean(webmcpAsk), () => answerWebmcp(false));

  const refreshDriveDirty = useCallback(async () => {
    if (readSyncPreferences().backend !== "google-drive") return;
    const dirty = await isStoreDirtyForBackend(storeRef.current, "google-drive").catch(() => false);
    setSyncDirty(dirty);
  }, []);

  const performSyncOnce = useCallback(async (trigger: SyncTrigger): Promise<{ ok: boolean; changedDuring: boolean }> => {
    const syncInput = storeRef.current;
    setSyncStatus(syncStatusSyncing() as SyncStatus);
    try {
      const result = await syncLessonStore(syncInput, Date.now(), { interactive: trigger === "grant" });
      await uploadSyncedAudio(result.deviceId, new Set(result.store.lessons.map((lesson) => lesson.id)));
      const changedDuring = storeRef.current !== syncInput;
      if (!changedDuring && JSON.stringify(syncInput) !== JSON.stringify(result.store)) setStoreState(result.store);
      lastSyncError.current = "";
      setSyncStatus(syncStatusSuccess(result.summary, result.summary.uploaded, result.summary.downloaded) as SyncStatus);
      if (readSyncPreferences().backend === "google-drive") applyTrigger(decideTrigger({ type: "sync-succeeded" }, triggerStateRef.current));
      return { ok: true, changedDuring };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Lỗi không xác định.";
      console.error("Cross-device sync failed", error);
      const folderMessage = error instanceof Error && (error.name === "FolderPermissionError" || error.name === "FolderGoneError") ? error.message : null;
      const quotaMessage = folderMessage ?? (error instanceof SyncQuotaError ? tx(uiLangRef.current, "notice.syncQuota", { reset: formatQuotaReset(uiLangRef.current) }) : null);
      setSyncStatus(syncStatusError(quotaMessage ?? tx(uiLangRef.current, "notice.syncFail", {}), error instanceof Error && error.name === "FolderPermissionError") as SyncStatus);
      if (!folderMessage && lastSyncError.current !== message) {
        setNotice(quotaMessage ?? tx(uiLangRef.current, "notice.syncFail", {}));
      }
      // Folder permission/gone: top-bar icon carries the state — never toast
      // (auto-sync on every reopen re-toasted this). Still record for dedupe.
      lastSyncError.current = message;
      if (readSyncPreferences().backend === "google-drive") applyTrigger(decideTrigger({ type: "sync-failed", trigger, drive: true }, triggerStateRef.current));
      return { ok: false, changedDuring: storeRef.current !== syncInput };
    }
  }, [applyTrigger]);

  const syncNow = useCallback(async (trigger: SyncTrigger = "manual"): Promise<boolean> => {
    if (!syncBackendActive()) {
      setSyncStatus(syncStatusOff() as SyncStatus);
      return false;
    }
    if (readSyncPreferences().backend === "google-drive") {
      // PO-D7: pure decideTrigger coalesces requests during a run into at most one bù run.
      const decision = applyTrigger(decideTrigger({ type: "request", trigger }, triggerStateRef.current));
      if (decision.kind === "coalesce") return driveRunPromise.current ?? Promise.resolve(false);
      syncInProgress.current = true;
      const run = (async () => {
        let outcome = await performSyncOnce(trigger);
        const fin = applyTrigger(decideTrigger({ type: "run-finished", changedDuring: outcome.changedDuring }, triggerStateRef.current));
        if (fin.kind === "rerun") { syncInProgress.current = true; applyTrigger(decideTrigger({ type: "run-started" }, triggerStateRef.current)); outcome = await performSyncOnce(trigger); applyTrigger(decideTrigger({ type: "run-finished", changedDuring: false }, triggerStateRef.current)); }
        return outcome.ok;
      })();
      driveRunPromise.current = run;
      try { return await run; } finally { syncInProgress.current = triggerStateRef.current.inProgress; driveRunPromise.current = null; drivePendingRun.current = triggerStateRef.current.pendingRun; eodDueDuringRun.current = triggerStateRef.current.eodDueDuringRun; void refreshDriveDirty(); }
    }
    if (syncInProgress.current) {
      syncQueued.current = true;
      return false;
    }
    syncInProgress.current = true;
    try {
      const outcome = await performSyncOnce(trigger);
      if (outcome.ok && outcome.changedDuring) syncQueued.current = true;
      return outcome.ok;
    } finally {
      syncInProgress.current = false;
      if (syncQueued.current) {
        syncQueued.current = false;
        window.setTimeout(() => void syncNowRef.current(), 0);
      }
    }
  }, [performSyncOnce, refreshDriveDirty, applyTrigger]);
  useEffect(() => {
    syncNowRef.current = syncNow;
  }, [syncNow]);

  // PO-D2: Drive syncs automatically only at end of the local calendar day (catch-up on the first foreground of a new session), or when a pending EOD run retries on an offline→online transition. All other Drive events only refresh dirty state and evaluate the due date.
  const evaluateDriveEod = useCallback(async (reason: "hydrate" | "foreground" | "store" | "interval" | "online") => {
    if (readSyncPreferences().backend !== "google-drive") return;
    // Concurrent evaluations must share one meta read and one decision; two racing reads can both
    // see the pre-sync meta and start duplicate EOD runs. A call arriving mid-flight is NOT dropped:
    // its reason is queued and re-evaluated once this run settles. Dropping it lost the offline→online
    // retry when `online` fired during a hydrate/store eval (PO-D6 CI flake: syncLists never moved).
    if (eodEvalInFlight.current) {
      if (reason === "online" || !eodEvalQueued.current) eodEvalQueued.current = reason;
      return eodEvalInFlight.current;
    }
    let currentReason = reason;
    const run = (async () => {
      for (;;) {
        const meta = await readSyncMeta("google-drive").catch(() => undefined);
        const decision = applyTrigger(decideTrigger({ type: "evaluate", reason: currentReason, eodDue: isEodDue(meta?.lastSyncSuccessAt, Date.now()), online: navigator.onLine }, triggerStateRef.current));
        // Mirror coalesce flags into legacy refs read by syncNow adapter.
        drivePendingRun.current = triggerStateRef.current.pendingRun;
        eodDueDuringRun.current = triggerStateRef.current.eodDueDuringRun;
        if (decision.kind === "sync-eod") await syncNowRef.current("eod");
        const queued = eodEvalQueued.current;
        if (!queued) break;
        eodEvalQueued.current = null;
        currentReason = queued;
      }
    })();
    eodEvalInFlight.current = run;
    try {
      await run;
    } finally {
      if (eodEvalInFlight.current === run) eodEvalInFlight.current = null;
    }
  }, [applyTrigger]);

  const scheduleDriveEodEval = useCallback(() => {
    if (eodEvalTimer.current !== null) return;
    eodEvalTimer.current = window.setTimeout(() => {
      eodEvalTimer.current = null;
      void evaluateDriveEod("hydrate");
    }, 0);
  }, [evaluateDriveEod]);

  useEffect(() => {
    const refresh = () => {
      const prefs = readSyncPreferences();
      setSyncBackend(prefs.backend);
      const enabled = prefs.backend !== "off";
      setSyncStatus((current) => enabled
        ? (current.state === "off" ? { state: "idle", message: "Đồng bộ đã bật." } : current)
        : { state: "off", message: "" });
      if (!enabled) {
        setSyncDirty(false);
        applyTrigger(decideTrigger({ type: "backend-disabled" }, triggerStateRef.current));
      } else if (prefs.backend === "google-drive") {
        void refreshDriveDirty();
        scheduleDriveEodEval();
      } else if (hydrated) {
        void syncNowRef.current();
      }
    };
    refresh();
    window.addEventListener(SYNC_PREFS_EVENT, refresh);
    return () => window.removeEventListener(SYNC_PREFS_EVENT, refresh);
  }, [hydrated, refreshDriveDirty, scheduleDriveEodEval, applyTrigger]);

  useEffect(() => {
    if (!hydrated || syncDisabled || !syncBackendActive()) return;
    if (readSyncPreferences().backend === "google-drive") {
      void refreshDriveDirty();
      void evaluateDriveEod("store");
      return;
    }
    const timer = window.setTimeout(() => void syncNowRef.current(), 20_000);
    return () => window.clearTimeout(timer);
  }, [store, hydrated, syncDisabled, refreshDriveDirty, evaluateDriveEod]);

  useEffect(() => {
    if (!hydrated || !syncBackendActive()) return;
    const isDrive = () => readSyncPreferences().backend === "google-drive";
    const onForeground = () => {
      if (document.visibilityState !== "visible") return;
      if (isDrive()) void evaluateDriveEod("foreground");
      else void syncNowRef.current();
    };
    const onOnline = () => {
      if (isDrive()) void evaluateDriveEod("online");
      else if (document.visibilityState === "visible") void syncNowRef.current();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onForeground);
    document.addEventListener("visibilitychange", onForeground);
    const timer = window.setInterval(() => {
      if (isDrive()) void evaluateDriveEod("interval");
      else void syncNowRef.current();
    }, syncBackend === "google-drive" ? 60_000 : 5 * 60_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onForeground);
      document.removeEventListener("visibilitychange", onForeground);
      window.clearInterval(timer);
    };
  }, [hydrated, syncDisabled, syncBackend, evaluateDriveEod]);

  useEffect(() => {
    // A publish/unpublish that could not reach the Directory is remembered there and retried here.
    const flush = () => {
      void flushDirectoryPending().catch(() => undefined);
    };
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);

  const downloadRecording = useCallback((lessonId: string) => {
    if (!syncBackendActive() || !readSyncPreferences().audioEnabled) return;
    void downloadSyncedRecording(lessonId).catch((error: unknown) => {
      console.error("Could not download synced recording", error);
      const message = error instanceof Error ? error.message : "Lỗi không xác định.";
      if (lastSyncError.current !== message) {
        setNotice(tx(uiLangRef.current, "notice.recordingFail", {}));
        lastSyncError.current = message;
      }
    });
  }, [setNotice]);

  const patchLesson = useCallback((lessonId: string, patch: (lesson: Lesson) => Lesson) => {
    setStoreState((current) => ({ ...current, lessons: applyPatchLesson(current.lessons, lessonId, patch).lessons }));
  }, []);

  const gradeCurrent = useCallback((ok: boolean) => {
    gradeResolve.current?.(ok);
  }, []);

  const gradeStoppedCurrent = useCallback((ok: boolean) => {
    const target = stoppedGradeTarget;
    if (!target) return;
    const lesson = storeRef.current.lessons.find((item) => item.id === target.lessonId);
    const pair = lesson?.pairs[target.pairIndex];
    if (!lesson || !pair) { setStoppedGradeTarget(null); return; }
    patchLesson(lesson.id, (current) => ({
      ...current,
      lastListenedAt: new Date().toISOString(),
      playPhase: undefined,
      currentIndex: Math.min(current.pairs.length - 1, target.pairIndex + 1),
      pairs: current.pairs.map((item) => (item.id === pair.id ? withGrade(item, ok, Date.now()) : item)),
    }));
    setStoppedGradeTarget(null);
    if (!ok) showDifficultHint(pair.id);
  }, [patchLesson, setStoppedGradeTarget, showDifficultHint, stoppedGradeTarget]);

  const holdGrade = useCallback(() => {
    holdResolve.current?.();
  }, []);

  // ADR 0171: resume a paused grade countdown with its remaining budget.
  const resumeGrade = useCallback(() => {
    gradeResumeResolve.current?.();
  }, []);

  const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

  const waitPause = useCallback((ms: number) =>
    new Promise<void>((resolve) => {
      pauseResolve.current = resolve;
      window.setTimeout(resolve, ms);
    }), []);

  const skipPause = useCallback(() => {
    skipFlag.current = true;
    pauseResolve.current?.();
    listening.current?.cancel();
  }, []);

  // ADR 0074: one clip-first path for every practice-language step (lesson, difficult, review, replay).
  // Returns false (never throws) when there is no usable clip, so the caller drops to TTS in the same step.
  const notifyClipFallbackOnce = useCallback(() => {
    if (clipFallbackNotifiedRef.current) return;
    clipFallbackNotifiedRef.current = true;
    setNotice(tx(uiLangRef.current, "notice.clipFallback", {}));
  }, []);

  const tryPlayClip = useCallback(async (item: PlayItem): Promise<boolean> => {
    if (!originalFirstRef.current) return false;
    const lessonId = item.lessonId;
    let hasRecording = hasRecordingCacheRef.current.get(lessonId);
    if (hasRecording === undefined) {
      hasRecording = await hasSourceAudio(lessonId);
      // ADR 0135: never cache a negative — the recording is saved asynchronously
      // right after its lesson (import keepRecording), so a first check can race
      // the write and would silence clips for the whole page session.
      if (hasRecording) hasRecordingCacheRef.current.set(lessonId, hasRecording);
    }
    if (!hasRecording) return false;
    const clip = item.pair.clip;
    if (!clip) { notifyClipFallbackOnce(); return false; }
    try {
      const played = await playClipAwaitable(lessonId, clip, rateRef.current);
      if (!played) notifyClipFallbackOnce();
      return played;
    } catch (error) {
      console.error("Could not play the recorded clip", error);
      notifyClipFallbackOnce();
      return false;
    }
  }, [notifyClipFallbackOnce]);

  const systemRefFor = useCallback((item: PlayItem, lang: string): SystemAudioRef | undefined => {
    const base = lang.split("-")[0].toLowerCase();
    const audioKey = base === "vi" ? item.pair.viAudioKey : base === "en" ? item.pair.enAudioKey : undefined;
    if (!audioKey) return undefined;
    const lesson = storeRef.current.lessons.find((entry) => entry.id === item.lessonId);
    return { audioKey, feedId: lesson?.source?.feed };
  }, []);

  const replayCurrent = useCallback(() => {
    const item = currentItem.current;
    if (!item) return;
    replayRequested.current = true;
    cancelSpeech();
    stopSourceAudio();
    const run = runId.current;
    const lang = ttsLang(item.langPair.practice);
    replayPlayback.current = (async () => {
      if (await tryPlayClip(item)) return;
      if (runId.current !== run) return;
      if (await tryPlayCachedOrSystem(item.pair.english, lang, systemRefFor(item, lang), () => runId.current === run)) return;
      if (runId.current !== run) return;
      await speakChunksPinned(ENGINES, chunksForSpeech(item.pair.english), { lang, rate: rateRef.current, voiceId: voicesRef.current[voiceKey(lang)] }, () => runId.current === run, notifyFallback);
    })().catch((error) => {
      if (runId.current === run) setNotice(tx(uiLangRef.current, PLAYBACK_FAIL_I18N_KEY[classifyPlaybackError(error, typeof navigator !== "undefined" ? navigator.onLine : true)], {}));
    });
  }, [notifyFallback, tryPlayClip, tryPlayCachedOrSystem, systemRefFor]);

  const stopPlayback = useCallback(() => {
    const paused = playingRef.current;
    if (paused) setStoppedGradeTarget({ lessonId: paused.lessonId, pairIndex: paused.pairIndex });
    runId.current += 1;
    loopScopeRef.current = null;
    setLoopScopeState(null);
    sleepTimerRef.current = "off";
    setSleepTimerState("off");
    sleepEndsAtRef.current = null;
    setSleepEndsAt(null);
    skipFlag.current = false;
    replayRequested.current = false;
    gradeResolve.current?.(null);
    gradeResolve.current = null;
    holdResolve.current?.();
    holdResolve.current = null;
    gradeResumeResolve.current?.();
    gradeResumeResolve.current = null;
    setGradeHeld(false);
    pauseResolve.current?.();
    pauseResolve.current = null;
    stopSourceAudio();
    cancelSpeech();
    listening.current?.cancel();
    setPlaying(null);
    setRevealed(false);
    setPlayPhase(null);
    setPlayEnded(null);
    setMicFailure(null);
  }, []);

  const closeActiveLesson = useCallback(() => {
    stopPlayback();
    setActiveId(null);
    setSheetOpen(false);
  }, [stopPlayback]);

  const retryMic = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch (error) {
      console.error("Microphone permission was not given", error);
      setNotice(tx(uiLangRef.current, "speaking.micFail", {}));
      return false;
    }
    // Speaking was already enabled (with its consent) before the failure turned it off, so restore that mode.
    setSpeaking(micPrevMode.current);
    speakingRef.current = micPrevMode.current;
    setMicFailure(null);
    setNotice(tx(uiLangRef.current, "player.micRestored", {}));
    return true;
  }, []);

  // ADR 0133/R4: ask for the microphone only when the speak step starts,
  // never before first play, instead of letting the
  // first speak step fail. Already-granted permissions are left alone; a
  // denial falls through to the existing mic-failure flow in the speak step.
  const micPermissionAskedRef = useRef(false);
  const ensureMicPermissionOnFirstListen = useCallback(async () => {
    if (speakingRef.current === "off" || micPermissionAskedRef.current) return;
    micPermissionAskedRef.current = true;
    try {
      const status = await navigator.permissions?.query({ name: "microphone" } as PermissionDescriptor).catch(() => null);
      if (status && status.state !== "prompt") return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch (error) {
      console.error("Microphone permission was not given", error);
    }
  }, []);

  // First-speak speaking prompt (ADR 0143/R4): shown when the speaking
  // exercise starts, only while speakingPrompt is unset and recognition is supported.
  // Denial falls back to self-grading via the existing micFail/speaking-off path.
  const askSpeakingPromptOnFirstListen = useCallback(async () => {
    if (speakingPromptRef.current !== "unset") return;
    // Best-effort only: the lazy transcribe chunk may be unavailable offline
    // (not in the shell cache yet); a prompt failure must never block playback.
    const { TRANSCRIBERS } = await import("@/lib/transcribe").catch(() => ({ TRANSCRIBERS: [] as never[] }));
    if (TRANSCRIBERS.length === 0) return;
    const transcriber = TRANSCRIBERS[0];
    if (!transcriber.supported()) {
      // r7 C-edge #5: no SpeechRecognition at all — never enter the speak
      // phase pretending to listen. Route to self-grading now with a plain
      // notice; the speak-step label repeats the same guidance in place.
      setSpeaking("off"); speakingRef.current = "off";
      setNotice(tx(uiLangRef.current, "notice.noSpeechRecognition", {}));
      return;
    }
    const availability = await transcriber.availability("en-US").catch(() => "unavailable" as Availability);
    if (speakingPromptRef.current !== "unset") return;
    const on = await new Promise<boolean>((resolve) => {
      speakingPromptResolveRef.current = resolve;
      setSpeakingPromptAsk({ availability, resolve });
    });
    speakingPromptResolveRef.current = null;
    setSpeakingPromptAsk(null);
    if (!on) {
      setSpeakingPrompt("off");
      setSpeaking("off"); speakingRef.current = "off";
      return;
    }
    setSpeakingPrompt("on");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      const mode: SpeakingMode = availability === "available" ? "local" : "network";
      setSpeaking(mode); speakingRef.current = mode;
    } catch (error) {
      console.error("Microphone permission was not given", error);
      setSpeaking("off"); speakingRef.current = "off";
      setNotice(tx(uiLangRef.current, "speaking.micFail", {}));
    }
  }, [setSpeakingPrompt]);

  const playPairs = useCallback(async (kind: "lesson" | "difficult" | "pair" | "practice", lessonId: string, items: PlayItem[], resumePhase?: PlayPhase) => {
    // ADR 0085: only a missing speechSynthesis with no other engine able to speak is "unsupported".
    // A configured cloud voice (registered by ensureEnabledFeatures below) must still get its chance;
    // when speechSynthesis exists, a playback failure is reported as playbackFail, never as unsupported.
    if (!("speechSynthesis" in window) && !ENGINES.some((engine) => engine.id !== "browser" && engine.supports("en-US"))) {
      setNotice(`${tx(uiLangRef.current, "notice.speechUnsupported", {})} ${tx(uiLangRef.current, "notice.speechUnsupportedNext", {})}`);
      return;
    }
    runId.current += 1;
    const myRun = runId.current;
    // R4: never block first play on mic consent. Audio starts immediately;
    // the speaking prompt / mic permission are asked only when the first
    // speak step actually starts (see the step.listen branch below).
    clipFallbackNotifiedRef.current = false;
    { const session = { kind, items: items.map((item) => ({ lessonId: item.lessonId, pairId: item.pair.id, index: item.index })) }; playSessionRef.current = session; setPlaySession(session); }
    stopSourceAudio();
    cancelSpeech();
    listening.current?.cancel();
    if (kind === "lesson") { tally.current = { correct: 0, total: 0 }; tallyByPair.current = new Map(); }
    gradeCounts.current = { ok: 0, no: 0, skipped: 0, notOkRefs: [] };
    setPlayEnded(null);
    setSummary(null);
    setAttempt(null);
    try {
      await ensureEnabledFeatures();
      if (runId.current !== myRun) return;
      // Warm voices before the first utterance (cold-start fix): the first
      // library tap otherwise raced voiceschanged and spoke the VN prompt
      // voiceless/silent while later sentences were fine.
      try { if ("speechSynthesis" in window) await loadVoices(window.speechSynthesis); } catch { /* best-effort */ }
      if (runId.current !== myRun) return;
      let isFirstPass = true;
      for (;;) {
      for (const item of items) {
        if (runId.current !== myRun) return;
        currentItem.current = item;
        lastAttemptRef.current = null;
        setStoppedGradeTarget(null);
        let micFailedForItem = false;
        setMicFailure(null);
        setPlaying({ kind, lessonId: item.lessonId, pairIndex: item.index });
        if (kind !== "lesson") setActiveId(item.lessonId);
        const firstOfRun = isFirstPass && item === items[0];
        if (kind === "lesson") patchLesson(item.lessonId, (lesson) => ({ ...lesson, currentIndex: item.index, completed: false, lastListenedAt: new Date().toISOString(), playPhase: firstOfRun && resumePhase ? resumePhase : "listen" }));
        setRevealed(false);
        setPlayPhase("listen");
        setPromptText(promptTextForPair(item.pair, orderRef.current));
        setPromptVisible(showPromptRef.current);
        // ADR 0054 auto-loop: when on, the whole listen→speak cycle of THIS
        // pair repeats (same rate/mode) until the toggle is switched off,
        // the sentence changes (goTo) or playback stops (stopPlayback) —
        // both clear loopRef. The self-grade below still runs once, after
        // the loop exits. Seek/score timing inside a cycle is unchanged.
        let lastPauseMs = 5000;
        for (;;) {
        for (const step of stepsForPair(item.pair, item.index, scaleRef.current, orderRef.current, speakViRef.current, item.langPair)) {
          if (runId.current !== myRun) return;
          if (step.kind === "reveal") {
            setPlayStepKind("reveal");
            setRevealed(true);
            setPlayPhase("reveal");
            setStoppedGradeTarget({ lessonId: item.lessonId, pairIndex: item.index });
            if (kind === "lesson") patchLesson(item.lessonId, (l) => ({ ...l, playPhase: "reveal" }));
            continue;
          }
          const resumeThis = firstOfRun && resumePhase === "speak" && step.listen;
          if (firstOfRun && resumePhase === "reveal") { setRevealed(true); setPlayPhase("reveal"); setStoppedGradeTarget({ lessonId: item.lessonId, pairIndex: item.index }); break; }
          if (resumeThis) {
            setPlayStepKind("prompt");
            setPlayPhase("speak");
            if (kind === "lesson") patchLesson(item.lessonId, (l) => ({ ...l, playPhase: "speak" }));
          } else {
            setPlayStepKind(step.listen ? "prompt" : "model");
            setPlayPhase("listen");
            // ADR 0074: clip errors are caught inside tryPlayClip and fall back to TTS in this
            // same step; a TTS failure still surfaces to the outer catch (ADR 0066 notice).
            const playedClip = originalFirstRef.current && stepIsPracticeSentence(step, item.pair, item.langPair) ? await tryPlayClip(item) : false;
            if (runId.current !== myRun) return;
            const playedSystem = !playedClip && step.text ? await tryPlayCachedOrSystem(step.text, step.lang, systemRefFor(item, step.lang), () => runId.current === myRun) : false;
            if (runId.current !== myRun) return;
            if (!playedClip && !playedSystem) {
              // One pinned engine/voice for the whole step (cold-start fix):
              // re-resolving per chunk switched voices mid-sentence on first
              // play when a package registered late; the flat 300ms gap also
              // broke comma-less word chunks into audible pieces.
              await speakChunksPinned(ENGINES, chunksForSpeech(step.text), { lang: step.lang, rate: rateRef.current, voiceId: voicesRef.current[voiceKey(step.lang)] }, () => runId.current === myRun, notifyFallback);
            }
          }
          if (runId.current !== myRun) return;
          if (step.listen) {
            setPlayPhase("speak");
            if (kind === "lesson") patchLesson(item.lessonId, (l) => ({ ...l, playPhase: "speak" }));
          }
          if (step.listen && item.langPair.practice === "en" && (speakingPromptRef.current === "unset" || speakingRef.current !== "off")) {
            await askSpeakingPromptOnFirstListen();
            if (runId.current !== myRun) return;
            await ensureMicPermissionOnFirstListen();
            if (runId.current !== myRun) return;
          }
          if (step.listen && speakingRef.current !== "off" && item.langPair.practice === "en") {
            // The pause is when the learner answers, so listen through it instead of waiting.
            // ADR 0131: ONE deadline for ring and mic. The ring reads it from speakWindow; fresh
            // speech extends it via onDeadline instead of the mic being cut at a hard cap.
            // Lazy import (perf gate, ADR 0046): keep listen/transcribe out of the home chunks.
            setSpeakWindow(null);
            const { listen } = await import("@/lib/listen");
            if (runId.current !== myRun) return;
            lastPauseMs = step.pauseAfterMs;
            const heard = listen({ lang: "en-US", allowNetwork: speakingRef.current === "network", windowMs: step.pauseAfterMs, onDeadline: (deadlineAt, startedAt) => { if (runId.current === myRun) setSpeakWindow({ startedAt, deadlineAt }); } });
            listening.current = heard;
            const outcome = await heard.done;
            listening.current = null;
            if (runId.current !== myRun) return;
            if (outcome.cancelled && !skipFlag.current) return;
            skipFlag.current = false;
            if (outcome.cancelled) {
              // skipped via "Xong rồi": fall through to the reveal without scoring
            } else if (outcome.error) {
              // A mic failure must not silently drop this sentence's grade: force the sheet open (even from
              // mini mode) so the self-grade loop below runs for exactly this pair, and keep the notice up.
              micFailedForItem = true;
              const currentMode: string = speakingRef.current;
              if (currentMode !== "off") micPrevMode.current = currentMode as Exclude<SpeakingMode, "off">;
              setSpeaking("off");
              speakingRef.current = "off";
              const kind = outcome.error === "not-allowed" || outcome.error === "service-not-allowed" ? "denied" : "fail";
              setMicFailure({ lessonId: item.lessonId, pairIndex: item.index, kind });
              setNotice(tx(uiLangRef.current, "practice.micFailSwitch", {}));
              sheetOpenRef.current = true;
              setSheetOpen(true);
            } else {
              const result = scoreAttempt(item.pair.english, outcome.heard);
              if (result.level !== "silent") lastAttemptRef.current = result;
              setAttempt({ lessonId: item.lessonId, pairIndex: item.index, result });
              if (result.level !== "silent") {
                tally.current = applyLatestTally(tallyByPair.current, `${item.lessonId}:${item.pair.id}`, result.level === "correct");
                patchLesson(item.lessonId, (lesson) => ({
                  ...lesson,
                  pairs: lesson.pairs.map((pair) => (pair.id === item.pair.id ? withAttempt(pair, result.score) : pair)),
                }));
              }
            }
          } else {
            const speakStartedAt = Date.now();
            setSpeakWindow({ startedAt: speakStartedAt, deadlineAt: speakStartedAt + step.pauseAfterMs });
            await waitPause(step.pauseAfterMs);
            skipFlag.current = false;
          }
          if (runId.current !== myRun) return;
        }
        if (loopScopeRef.current === "sentence" && !sleepExpired()) { setPlayPhase("listen"); setRevealed(false); continue; }
        break;
        }
        if ((sheetOpenRef.current || micFailedForItem || speakingRef.current === "off") && runId.current === myRun) {
          let graded: boolean | null = null;
          let remaining = GRADE_WINDOW_MS;
          let windowTotalMs = GRADE_WINDOW_MS;
          let deadlineAt = Date.now() + GRADE_WINDOW_MS;
          let deadline = createDeadline(GRADE_WINDOW_MS, deadlineAt - GRADE_WINDOW_MS);
          setGradeHeld(false);
          setGradeCycle((value) => value + 1);
          setGradeWindow({ startedAt: deadlineAt - GRADE_WINDOW_MS, deadlineAt });
          const captureRespeak = async () => {
            if (speakingRef.current === "off" || item.langPair.practice !== "en") return;
            await replayPlayback.current?.catch(() => {});
            if (runId.current !== myRun) return;
            setPlayPhase("speak");
            const { listen } = await import("@/lib/listen");
            if (runId.current !== myRun) return;
            const heard = listen({ lang: "en-US", allowNetwork: speakingRef.current === "network", windowMs: lastPauseMs, onDeadline: (deadlineAt, startedAt) => { if (runId.current === myRun) setSpeakWindow({ startedAt, deadlineAt }); } });
            listening.current = heard;
            const outcome = await heard.done;
            listening.current = null;
            if (runId.current !== myRun || outcome.cancelled || outcome.error) return;
            const result = scoreAttempt(item.pair.english, outcome.heard);
            setAttempt({ lessonId: item.lessonId, pairIndex: item.index, result });
            if (result.level !== "silent") {
              tally.current = applyLatestTally(tallyByPair.current, `${item.lessonId}:${item.pair.id}`, result.level === "correct");
              patchLesson(item.lessonId, (lesson) => ({ ...lesson, pairs: lesson.pairs.map((pair) => (pair.id === item.pair.id ? withAttempt(pair, result.score) : pair)) }));
            }
          };
          while (graded === null) {
            const outcome = await Promise.race([
              new Promise<boolean | null>((resolve) => { gradeResolve.current = resolve; }),
              sleep(remaining).then(() => "timeout" as const),
              new Promise<"hold">((resolve) => { holdResolve.current = () => resolve("hold"); }),
            ]);
            gradeResolve.current = null;
            holdResolve.current = null;
            if (runId.current !== myRun) return;
            if (outcome === "hold") {
              // ADR 0171: pause freezes the countdown with its remaining
              // budget (no indefinite parking). Resume continues it; a tap
              // grades now; a replay re-speaks and restarts the window.
              const frozen = deadline.freeze(Date.now());
              remaining = frozen.remainingMs;
              setGradeFrozen({ seconds: frozen.seconds, fraction: frozen.fraction });
              setGradeHeld(true);
              let heldOutcome: boolean | "replay" | "resume" = "resume";
              let settled = false;
              while (!settled) {
                const next = await Promise.race([
                  new Promise<boolean | null>((resolve) => { gradeResolve.current = resolve; }),
                  new Promise<"resume">((resolve) => { gradeResumeResolve.current = () => resolve("resume"); }),
                  sleep(250).then(() => "tick" as const),
                ]);
                gradeResolve.current = null;
                gradeResumeResolve.current = null;
                if (runId.current !== myRun) return;
                if (next === "tick") {
                  if (replayRequested.current) { heldOutcome = "replay"; settled = true; }
                } else if (next === "resume") {
                  heldOutcome = "resume";
                  settled = true;
                } else if (next !== null) {
                  heldOutcome = next;
                  settled = true;
                }
              }
              if (heldOutcome === "resume") {
                const w = deadline.resume(remaining, Date.now());
                windowTotalMs = deadline.totalMs;
                deadlineAt = w.deadlineAt;
                setGradeFrozen(null);
                setGradeWindow(w);
                setGradeCycle((value) => value + 1);
                setGradeHeld(false);
                continue;
              }
              if (heldOutcome === "replay") {
                replayRequested.current = false;
                await captureRespeak();
                setGradeFrozen(null);
                windowTotalMs = GRADE_WINDOW_MS;
                setGradeHeld(false);
                setGradeCycle((value) => value + 1);
                deadlineAt = Date.now() + GRADE_WINDOW_MS;
                deadline = createDeadline(GRADE_WINDOW_MS, deadlineAt - GRADE_WINDOW_MS);
                setGradeWindow({ startedAt: deadlineAt - GRADE_WINDOW_MS, deadlineAt });
                remaining = GRADE_WINDOW_MS;
                continue;
              }
              graded = heldOutcome;
              break;
            }
            if (outcome === "timeout") {
              if (replayRequested.current) {
                replayRequested.current = false;
                await captureRespeak();
                remaining = GRADE_WINDOW_MS;
                setGradeCycle((value) => value + 1);
                deadlineAt = Date.now() + GRADE_WINDOW_MS;
                deadline = createDeadline(GRADE_WINDOW_MS, deadlineAt - GRADE_WINDOW_MS);
                setGradeWindow({ startedAt: deadlineAt - GRADE_WINDOW_MS, deadlineAt });
                continue;
              }
              // ADR 0171: no tap by expiry — auto-grade from the last
              // non-silent attempt (>= 0.90 Ổn, else Chưa ổn; silent/none false).
              const engine = createAttemptEngine(item.pair.english);
              if (lastAttemptRef.current) engine.ingest({ kind: "heard", text: lastAttemptRef.current.heard });
              const resolution = engine.expire();
              graded = resolution.ok;
              // r7 C-edge #6: auto-grading must leave a visible trace naming
              // the result (non-blocking; advance continues immediately).
              setNotice(tx(uiLangRef.current, resolution.notice === "auto-ok" ? "notice.autoGradedOk" : resolution.notice === "auto-no" ? "notice.autoGradedNo" : "notice.autoGradedNoSilent", {}));
              break;
            }
            graded = outcome;
          }
          setGradeHeld(false);
          setGradeFrozen(null);
          setStoppedGradeTarget(null);
          if (graded !== null) {
            const lessonObj = storeRef.current.lessons.find((l) => l.id === item.lessonId);
            const pairBefore = lessonObj?.pairs.find((p) => p.id === item.pair.id);
            if (pairBefore) {
              setLastGrade({ lessonId: item.lessonId, pairId: item.pair.id, pairBefore: { ...pairBefore }, ok: graded, now: Date.now() });
            }
            if (graded) gradeCounts.current.ok += 1;
            else { gradeCounts.current.no += 1; gradeCounts.current.notOkRefs.push({ lessonId: item.lessonId, pairId: item.pair.id }); }
            patchLesson(item.lessonId, (lesson) => ({
              ...lesson,
              lastListenedAt: new Date().toISOString(),
              pairs: lesson.pairs.map((pair) => (pair.id === item.pair.id ? withGrade(pair, graded, Date.now()) : pair)),
            }));
            if (!graded) showDifficultHint(item.pair.id);
          }
          setGradeWindow(null);
        }
        // ADR 0060: sentence boundary — the only place the sleep timer may
        // stop playback, so a sentence (and its self-grade) always finishes.
        if (sleepExpired()) {
          sleepTimerRef.current = "off";
          setSleepTimerState("off");
          sleepEndsAtRef.current = null;
          setSleepEndsAt(null);
          setNotice(tx(uiLangRef.current, "player.sleepStopped", {}));
          setPlaying(null);
          setRevealed(false);
          setPlayPhase(null);
          return;
        }
      }
      // ADR 0168 D2: list-scope wraps to the first item of this pass list and
      // repeats until toggled off / navigated / stopped / sleep-expired (all
      // clear loopScopeRef or trip the gates above). Self-grade counts restart
      // per pass so the exit summary reflects the final pass (latest attempt
      // wins per sentence); the auto-score tally already keeps only the
      // latest attempt per pair via applyLatestTally across passes.
      if (loopScopeRef.current === "list" && !sleepExpired() && items.length > 0) {
        isFirstPass = false;
        gradeCounts.current = { ok: 0, no: 0, skipped: 0, notOkRefs: [] };
        continue;
      }
      break;
      }
      if (kind === "lesson") {
        patchLesson(lessonId, (lesson) => ({ ...lesson, currentIndex: 0, completed: true, lastListenedAt: new Date().toISOString(), playPhase: undefined }));
        if (tally.current.total > 0) {
          setSummary({ ...tally.current });
          setNotice(tx(uiLangRef.current, "notice.lessonDoneSpeaking", { correct: tally.current.correct, total: tally.current.total }));
        } else {
          setNotice(tx(uiLangRef.current, "notice.lessonDone", {}));
        }
      }
      sleepTimerRef.current = "off";
      setSleepTimerState("off");
      sleepEndsAtRef.current = null;
      setSleepEndsAt(null);
      setPlayEnded({ ok: gradeCounts.current.ok, no: gradeCounts.current.no, skipped: gradeCounts.current.skipped, total: items.length, kind, lessonId, pairIndex: items[items.length - 1]?.index ?? 0, notOkRefs: [...gradeCounts.current.notOkRefs] });
      setPlaying(null);
      setRevealed(false);
      setPlayPhase(null);
    } catch (error) {
      if (runId.current === myRun) {
        console.error("Playback failed", error);
        // R6: name the actual failure kind (no network / audio load / on-device voice) + next step.
        setNotice(tx(uiLangRef.current, PLAYBACK_FAIL_I18N_KEY[classifyPlaybackError(error, typeof navigator !== "undefined" ? navigator.onLine : true)], {}));
        setPlaying(null);
        setPlayPhase(null);
      }
    }
  }, [patchLesson, notifyFallback, waitPause, ensureEnabledFeatures, showDifficultHint, sleepExpired, tryPlayClip, tryPlayCachedOrSystem, systemRefFor, askSpeakingPromptOnFirstListen, ensureMicPermissionOnFirstListen]);

  const playLesson = useCallback((lesson: Lesson, from?: number) => {
    void prefetchLessonSystemAudio(lesson).catch(() => undefined);
    downloadRecording(lesson.id);
    const langPair = lessonLangPair(lesson);
    if (linkedDevice()) {
      for (const pair of lesson.pairs.slice(0, 3)) {
        void lmtClip(pair.english, langPair.practice).catch(() => undefined);
        void lmtClip(pair.vietnamese, langPair.meaning).catch(() => undefined);
      }
    }
    const items = lesson.pairs.map((pair, index) => ({ pair, index, lessonId: lesson.id, langPair }));
    if (!items.length || items.some(({ pair }) => !pair.english.trim())) {
      setNotice(tx(uiLangRef.current, "notice.noPracticeSentence", {}));
      return;
    }
    const resuming = from === undefined && !lesson.completed;
    const start = from ?? (lesson.completed ? 0 : Math.min(lesson.currentIndex, items.length - 1));
    setActiveId(lesson.id);
    void playPairs("lesson", lesson.id, items.slice(start), resuming ? lesson.playPhase : undefined);
  }, [downloadRecording, playPairs]);

  const openLesson = useCallback((lesson: Lesson) => {
    void prefetchLessonSystemAudio(lesson).catch(() => undefined);
    downloadRecording(lesson.id);
    setActiveId(lesson.id);
    setPlayEnded(null);
    playSessionRef.current = null; setPlaySession(null);
    setPlayPhase(null);
    setSheetOpen(true);
  }, [downloadRecording]);

  const goTo = useCallback((index: number) => {
    loopScopeRef.current = null;
    setLoopScopeState(null);
    // ADR 0160: non-lesson sessions (due/difficult) navigate by SESSION position, not lesson pair index.
    const session = playSessionRef.current;
    if (session && session.kind !== "lesson" && session.items.length) {
      const next = Math.min(session.items.length - 1, Math.max(0, index));
      const items = session.items.slice(next).flatMap(({ lessonId, pairId }) => { const l = storeRef.current.lessons.find((i) => i.id === lessonId); const pair = l?.pairs.find((pp) => pp.id === pairId); return l && pair ? [{ pair, index: l.pairs.indexOf(pair), lessonId: l.id, langPair: lessonLangPair(l) }] : []; });
      if (items.length) { setActiveId(items[0].lessonId); setSheetOpen(true); void playPairs(session.kind, items[0].lessonId, items); }
      return;
    }
    const lesson = storeRef.current.lessons.find((item) => item.id === activeRef.current);
    if (!lesson || !lesson.pairs.length) return;
    const next = Math.min(lesson.pairs.length - 1, Math.max(0, index));
    if (playingRef.current?.kind === "lesson") playLesson(lesson, next);
    else patchLesson(lesson.id, (item) => ({ ...item, currentIndex: next, completed: false }));
  }, [patchLesson, playLesson, playPairs]);

  const skip = useCallback((direction: -1 | 1) => {
    const session = playSessionRef.current;
    const playingNow = playingRef.current;
    if (session && session.kind !== "lesson" && playingNow) {
      const cur = session.items.findIndex((ref) => ref.lessonId === playingNow.lessonId && ref.index === playingNow.pairIndex);
      goTo((cur >= 0 ? cur : 0) + direction);
      return;
    }
    const lesson = storeRef.current.lessons.find((item) => item.id === activeRef.current);
    if (lesson) goTo(lesson.currentIndex + direction);
  }, [goTo]);

  const playOne = useCallback((lesson: Lesson, index: number) => {
    void playPairs("pair", lesson.id, [{ pair: lesson.pairs[index], index, lessonId: lesson.id, langPair: lessonLangPair(lesson) }]);
  }, [playPairs]);

  const playDifficult = useCallback(() => {
    const items = storeRef.current.lessons.flatMap((lesson) =>
      lesson.pairs.map((pair, index) => ({ pair, index, lessonId: lesson.id, langPair: lessonLangPair(lesson) })).filter(({ pair }) => pair.difficult),
    );
    if (items.length) void playPairs("difficult", items[0].lessonId, items);
  }, [playPairs]);

  const playReviewItems = useCallback((refs: { lessonId: string; pairId: string }[]) => {
    const items: PlayItem[] = [];
    for (const ref of refs) {
      const lesson = storeRef.current.lessons.find((item) => item.id === ref.lessonId);
      const index = lesson?.pairs.findIndex((pair) => pair.id === ref.pairId) ?? -1;
      if (lesson && index >= 0) items.push({ pair: lesson.pairs[index], index, lessonId: lesson.id, langPair: lessonLangPair(lesson) });
    }
    if (!items.length) return;
    setActiveId(items[0].lessonId);
    setSheetOpen(true);
    void playPairs("practice", items[0].lessonId, items);
  }, [playPairs]);

  const removePair = useCallback((lessonId: string, pairId: string) => {
    const lesson = storeRef.current.lessons.find((item) => item.id === lessonId);
    const index = lesson?.pairs.findIndex((pair) => pair.id === pairId) ?? -1;
    if (!lesson || index < 0) return;
    setRemoved({ lessonId, pair: lesson.pairs[index], index });
    patchLesson(lessonId, (item) => {
      const pairs = item.pairs.filter((pair) => pair.id !== pairId);
      return { ...item, pairs, currentIndex: Math.min(item.currentIndex, Math.max(0, pairs.length - 1)) };
    });
  }, [patchLesson]);

  const undoRemove = useCallback(() => {
    setRemoved((current) => {
      if (!current) return null;
      const { lessonId, pair, index } = current;
      patchLesson(lessonId, (lesson) => {
        const pairs = [...lesson.pairs];
        pairs.splice(Math.min(index, pairs.length), 0, pair);
        return { ...lesson, pairs };
      });
      return null;
    });
  }, [patchLesson]);

  const setAppearanceMode = useCallback((mode: AppearanceMode) => {
    setAppearanceModeState(mode);
    appearanceRef.current = mode;
    applyAppearance(mode);
  }, []);

  const undoGrade = useCallback(() => {
    setLastGrade((current) => {
      if (!current) return null;
      patchLesson(current.lessonId, (lesson) => ({
        ...lesson,
        pairs: lesson.pairs.map((pair) => (pair.id === current.pairId ? current.pairBefore : pair)),
      }));
      return null;
    });
  }, [patchLesson]);

  const markAudioRemoved = useCallback((lessonId: string) => {
    setRemovedAudio({ lessonId });
  }, []);

  const clearAudioRemoved = useCallback(() => {
    setRemovedAudio(null);
  }, []);

  const undoRemoveAudio = useCallback(() => {
    setRemovedAudio(null);
  }, []);

  const deleteLesson = useCallback((lesson: Lesson) => {
    // Confirmation lives in the Library card (large readable dialog); this only deletes.
    if (activeRef.current === lesson.id) {
      stopPlayback();
      setActiveId(null);
      setSheetOpen(false);
    }
    stopSourceAudio();
    if (lesson.id === SAMPLE_LESSON_ID || lesson.sample === true) {
      try { localStorage.setItem(SAMPLE_DISMISSED_KEY, "1"); } catch (error) { console.error("Could not remember sample removal", error); }
      setSampleSeeded(true);
    }
    deleteAudio(lesson.id).catch((error: unknown) => console.error("Could not delete the recording", error));
    setStoreState((current) => ({ ...current, lessons: current.lessons.filter((item) => item.id !== lesson.id) }));
    setRemoved((value) => (value?.lessonId === lesson.id ? null : value));
  }, [stopPlayback]);

  useHoldAwake(playing !== null && keepAwake);

  useEffect(() => {
    const lesson = store.lessons.find((item) => item.id === activeId);
    const isPlaying = playing?.kind === "lesson" && playing.lessonId === activeId;
    const index = isPlaying ? playing.pairIndex : lesson?.currentIndex ?? 0;
    syncMediaSession({
      title: lesson?.title,
      detail: lesson ? tx(uiLangRef.current, "media.detail", { n: index + 1, total: lesson.pairs.length }) : undefined,
      playing: isPlaying,
      handlers: {
        play: () => {
          const target = storeRef.current.lessons.find((item) => item.id === activeRef.current);
          if (target) playLesson(target);
        },
        pause: stopPlayback,
        previous: () => skip(-1),
        next: () => skip(1),
      },
    });
  }, [store.lessons, activeId, playing, playLesson, stopPlayback, skip]);

  const value: Api = {
    store, hydrated, setStore, patchLesson, notice, setNotice, removed, removePair, undoRemove, removedAudio, markAudioRemoved, clearAudioRemoved, undoRemoveAudio, lastGrade, undoGrade, deleteLesson,
    playing, playPhase, playStepKind, speakWindow, playEnded, playSession, gradeCurrent, stoppedGradeTarget, gradeStoppedCurrent, gradeHeld, gradeFrozen, gradeCycle, gradeWindow, holdGrade, resumeGrade, skipPause, replayCurrent, loopCurrent, loopScope: loopScopeState, lastLoopScope, setLoopScope, sleepTimer, sleepEndsAt, setSleepTimer, difficultHintPairId, showDifficultHint, activeId, sheetOpen, setSheetOpen, pauseScale, setPauseScale, practiceOrder, setPracticeOrder, showPromptText, setShowPromptText,     promptVisible, promptText, uiLang, setUiLang, appearanceMode, setAppearanceMode, rate, setRate, speechSupported, keepAwake, setKeepAwake, originalFirst, setOriginalFirst, speaking, setSpeaking, speakingPrompt, setSpeakingPrompt, micFailure, retryMic, attempt, summary, voices, setVoice, speakText, prefetchVoiceClips,
    playLesson, openLesson, stopPlayback, closeActiveLesson, goTo, playOne, playDifficult, playReviewItems, syncStatus, syncNow, syncBackend, syncDirty, eodPending,
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      {speakingPromptAsk && (
        <SpeakingPromptDialog uiLang={uiLang} availability={speakingPromptAsk.availability} onAnswer={(on) => speakingPromptResolveRef.current?.(on)} />
      )}
      {webmcpAsk && (
        <Suspense fallback={null}>
          <WebmcpConfirmDialog uiLang={uiLang} detail={webmcpAsk.detail} dialogRef={webmcpDialogRef as React.Ref<HTMLDivElement>} onAnswer={answerWebmcp} />
        </Suspense>
      )}
    </Ctx.Provider>
  );
}

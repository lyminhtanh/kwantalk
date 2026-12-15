"use client";

import { Icon } from "./icon-set";
import Link from "next/link";
import dynamic from "next/dynamic";
import { FormEvent, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useDialogFocus } from "./use-dialog-focus";
import { type GuidePage, answerGuide, answerPassages, guidePageByTitle, loadGuidePages, relatedGuide } from "@/lib/guide/search";
import { glossJargon } from "@/lib/guide/gloss";
import { aiGuideAvailable, askGuideModel } from "@/lib/guide/ai-guide";
import type { Passage } from "@/lib/guide/passages";
import { parseCommand } from "@/lib/guide/flow/commands";
import { COMMUNITY_STORAGE_KEY, loadCommunity, saveCommunity } from "@/lib/guide/flow/community-storage";
import { type CommunityEvent, type CommunityState, INITIAL_COMMUNITY } from "@/lib/guide/flow/community-types";
// Intent matchers load lazily on the first routed question, keeping them out of the home initial JS (ADR 0161 perf note).
import { INITIAL_TOOL, TOOL_STORAGE_KEY, loadTool, saveTool } from "@/lib/guide/tool-flow/tool-storage";
import type { ToolEvent, ToolState } from "@/lib/guide/tool-flow/tool-flow";
import { VAULT_STORAGE_KEY, loadVault, saveVault } from "@/lib/guide/flow/vault-storage";
import { INITIAL_VAULT, type VaultEvent, type VaultState } from "@/lib/guide/flow/vault-flow";
import { readVaultPrefs, writeVaultPrefs } from "@/lib/vaults";
import { DRIVE_STORAGE_KEY, loadDrive, saveDrive } from "@/lib/guide/drive/drive-storage";
import { INITIAL_DRIVE, type DriveEvent, type DriveState } from "@/lib/guide/drive/drive-flow";
import { SCHEDULE_FLOW_STORAGE_KEY, loadScheduleFlow, saveScheduleFlow } from "@/lib/guide/flow/schedule-storage";
import { INITIAL_SCHEDULE_FLOW, type ScheduleFlowEvent, type ScheduleFlowState } from "@/lib/guide/flow/schedule-flow";
import { readSchedulePrefs, writeSchedulePrefs } from "@/lib/review-schedule";
import { requestTourReplay } from "@/lib/guide/flow/player-tour-storage";
import { browserCommunityServices, browserSetupServices, readAppKey } from "@/lib/guide/flow/services";
import { SETUP_STORAGE_KEY, loadSetup, saveSetup } from "@/lib/guide/flow/storage";
import { INITIAL_SETUP, type SetupEvent, type SetupState, isWorkerAddress } from "@/lib/guide/flow/types";
import { parseSearchQuery } from "@/lib/community";
import { directoryUrl, publishReadiness } from "@/lib/community-api";
import { readCloudConfig } from "@/lib/speech/cloud";
import { appendTranscript, voiceErrorNotice } from "@/lib/guide/voice-input";
import { OWN_QUESTIONS_KEY, graduateNow, isGraduated, nextOwnQuestionCount, parseOwnQuestionCount } from "@/lib/guide/graduation";
import { CommunityCard } from "./guide-community-card";
/** Vault/Schedule cards load with their flow chunks, not in the initial guide-chat chunk. */
const VaultCard = dynamic(() => import("./guide-vault-card").then((m) => m.VaultCard), { ssr: false });
const ScheduleCard = dynamic(() => import("./guide-schedule-card").then((m) => m.ScheduleCard), { ssr: false });
import { SetupCard } from "./guide-setup-card";
import { BrandMark } from "./brand-mark";
import { useLessons } from "./providers";
import { t, tx, type UiLang } from "@/lib/i18n";

type AiAnswer =
  | { state: "pending" }
  | { state: "done"; text: string; sources: string[]; complete: boolean }
  | { state: "error"; question: string; passages: Passage[] };
type Message = { id: number; from: "user" | "guide"; text: string; pages?: GuidePage[]; suggestions?: GuidePage[]; offerSetup?: boolean; ai?: AiAnswer };

export const GUIDE_EVENT = "kwankii:guide";

/** Drive card loads with the drive package chunk, not in the initial guide-chat chunk (ADR 0041). */
const DriveCard = dynamic(() => import("@/lib/guide/drive/card").then((m) => m.DriveCard), { ssr: false });
/** Tool card loads with its flow chunk, not in the initial guide-chat chunk (ADR 0149). */
const ToolCard = dynamic(() => import("@/lib/guide/tool-flow/card").then((m) => m.ToolCard), { ssr: false });
const SOUND_STORAGE_KEY = "kwankii.guide-sound.v1";
const DRIVE_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim());
const THINKING_MIN_MS = 700;

/** Small label naming the screen a conversation was started from, so a chat carried across screens names its origin (ADR 0154). */
function guideScreenLabel(raw: string | null, lang: UiLang = "vi"): string {
  let path = raw ?? "/";
  if (path === "/kwantalk") path = "/";
  else if (path.startsWith("/kwantalk/")) path = path.slice("/kwantalk".length);
  path = path.replace(/\/+$/, "") || "/";
  if (lang === "en") {
    if (path === "/") return "Learn screen";
    if (path === "/schedule") return "Review schedule screen";
    if (path === "/my-lessons") return "My lessons screen";
    if (path === "/settings") return "Settings screen";
    if (path === "/import") return "Add lesson screen";
    if (path.startsWith("/setup")) return "Voice setup screen";
    return "another screen";
  }
  if (path === "/") return "màn Học";
  if (path === "/schedule") return "màn Lịch ôn";
  if (path === "/my-lessons") return "màn Bài của tôi";
  if (path === "/settings") return "màn Cài đặt";
  if (path === "/import") return "màn Thêm bài";
  if (path.startsWith("/setup")) return "màn Cài đặt giọng";
  return "màn khác";
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const GREETING = "Chào bạn. Hỏi mình cách dùng các tính năng của app, ví dụ cài giọng đám mây, sao lưu bài hay cài app lên điện thoại.";
const HELP = "Khi cài Cloudflare: gõ: “hủy” để dừng, “quay lại” để lùi bước, hoặc bấm nút trên thẻ.";

function Body({ text }: { text: string }) {
  const lines = text.split("\n").filter(Boolean);
  const steps = lines.filter((line) => /^\d+\.\s/.test(line));
  const prose = lines.filter((line) => !/^\d+\.\s/.test(line));
  return (
    <>
      {prose.slice(0, 1).map((line) => <p key={line}>{line}</p>)}
      {steps.length > 0 && <ol>{steps.map((line) => <li key={line}>{line.replace(/^\d+\.\s/, "")}</li>)}</ol>}
      {prose.slice(1).map((line) => <p key={line}>{line}</p>)}
    </>
  );
}

/** Floating help chat. Answers come from the bundled guide pages. The "Cài Cloudflare" flow can also save settings on this device, but only after the learner taps a button on its card. */
export function GuideChat() {
  const [open, setOpen] = useState(false);
  const [pillShrunk, setPillShrunk] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [setup, setSetup] = useState<SetupState>(INITIAL_SETUP);
  const [busy, setBusy] = useState(false);
  const [appKey, setAppKey] = useState("");
  const [needsSetup, setNeedsSetup] = useState(false);
  const [community, setCommunity] = useState<CommunityState>(INITIAL_COMMUNITY);
  const [vault, setVault] = useState<VaultState>(INITIAL_VAULT);
  const [drive, setDrive] = useState<DriveState>(INITIAL_DRIVE);
  const [scheduleFlow, setScheduleFlow] = useState<ScheduleFlowState>(INITIAL_SCHEDULE_FLOW);
  const [toolFlow, setToolFlow] = useState<ToolState>(INITIAL_TOOL);
  const [canPublish, setCanPublish] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [showBeginnerHelp, setShowBeginnerHelp] = useState(false);
  const [ownQuestions, setOwnQuestions] = useState(0);
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [flowHidden, setFlowHidden] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [thinking, setThinking] = useState(false);
  const [guidePages, setGuidePages] = useState<GuidePage[]>([]);
  const [micSupported, setMicSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState("");
  const [listScrollable, setListScrollable] = useState(false);
  const [listScrolledTop, setListScrolledTop] = useState(false);
  const [contextLabel, setContextLabel] = useState("");
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => { pathnameRef.current = pathname; }, [pathname]);
  const { store, setStore, patchLesson, syncNow, uiLang, openLesson } = useLessons();
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  // The listener below is registered once, so it reads the live state through refs.
  const setupRef = useRef(setup);
  const communityRef = useRef(community);
  const vaultRef = useRef(vault);
  const driveRef = useRef(drive);
  const scheduleFlowRef = useRef(scheduleFlow);
  const toolFlowRef = useRef(toolFlow);
  const busyRef = useRef(false);
  const storeRef = useRef(store);
  const soundRef = useRef(true);
  const thinkingRef = useRef(false);
  const ownQuestionsRef = useRef(0);
  const lastScrolledRef = useRef(0);
  const lastFlowRef = useRef("");
  const audioRef = useRef<AudioContext | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listenRef = useRef<{ cancel: () => void } | null>(null);
  /** Generation guard for a running tool flow (r2-C N1): force-cancel bumps it, so a late
   *  result from a hung draft request is discarded instead of resurrecting the card. */
  const toolGenRef = useRef(0);

  /** Soft two-note chime, made in the browser: no sound file, and never while the tab is hidden. */
  function playChime() {
    if (!soundRef.current || document.hidden) return;
    try {
      audioRef.current ??= new AudioContext();
      const context = audioRef.current;
      void context.resume();
      const now = context.currentTime;
      [740, 1108].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        const start = now + index * 0.09;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.1, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.4);
      });
    } catch {
      // Sound is a nicety only; a browser that refuses it changes nothing else.
    }
  }

  function toggleSound() {
    const next = !soundRef.current;
    soundRef.current = next;
    setSoundOn(next);
    window.localStorage.setItem(SOUND_STORAGE_KEY, next ? "1" : "0");
    if (next) playChime();
  }

  function say(...items: Omit<Message, "id">[]) {
    setMessages((current) => [...current, ...items.map((item) => ({ ...item, id: nextId.current++ }))]);
  }

  function update(next: SetupState) {
    setupRef.current = next;
    setSetup(next);
    window.localStorage.setItem(SETUP_STORAGE_KEY, saveSetup(next));
    setAppKey(readAppKey());
    const config = readCloudConfig();
    setNeedsSetup(!config.url || !config.key);
  }

  /** Sends one event to the setup flow. The flow code loads only now, not when the chat opens. */
  async function sendSetup(event: SetupEvent) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { runSetup } = await import("@/lib/guide/flow/setup-flow");
      update(await runSetup(setupRef.current, event, browserSetupServices()));
    } catch (error) {
      console.error("Setup flow failed", error);
      say({ from: "guide", text: "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function updateCommunity(next: CommunityState) {
    communityRef.current = next;
    setCommunity(next);
    window.localStorage.setItem(COMMUNITY_STORAGE_KEY, saveCommunity(next));
  }

  /** Sends one event to a public lessons flow. Like the setup flow, its code loads only now. */
  async function sendCommunity(event: CommunityEvent) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { runCommunity } = await import("@/lib/guide/flow/community-flow");
      const services = browserCommunityServices({ getStore: () => storeRef.current, setStore, patchLesson });
      updateCommunity(await runCommunity(communityRef.current, event, services));
    } catch (error) {
      console.error("Community flow failed", error);
      say({ from: "guide", text: "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function updateVault(next: VaultState) {
    vaultRef.current = next;
    setVault(next);
    window.localStorage.setItem(VAULT_STORAGE_KEY, saveVault(next));
  }

  /** Sends one event to the vault flow. Like the setup flow, its code loads only now, not when the chat opens. */
  async function sendVault(event: VaultEvent) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { runVault } = await import("@/lib/guide/flow/vault-flow");
      const services = { isEnabled: () => readVaultPrefs().enabled, setEnabled: (on: boolean) => writeVaultPrefs({ enabled: on }) };
      updateVault(await runVault(vaultRef.current, event, services));
    } catch (error) {
      console.error("Vault flow failed", error);
      say({ from: "guide", text: "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  /** Starts the vault flow, first putting away the other cards so only one card is open. */
  function startVault() {
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    if (setupRef.current.step !== "idle") update(INITIAL_SETUP);
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
    if (toolFlowRef.current.step !== "idle") updateToolFlow(INITIAL_TOOL);
    void sendVault({ type: "START" });
  }

  function updateDrive(next: DriveState) {
    driveRef.current = next;
    setDrive(next);
    window.localStorage.setItem(DRIVE_STORAGE_KEY, saveDrive(next));
  }

  async function sendDrive(event: DriveEvent) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const [{ runDrive }, { browserDriveServices }] = await Promise.all([
        import("@/lib/guide/drive/drive-flow"),
        import("@/lib/guide/drive/browser"),
      ]);
      const services = browserDriveServices({ syncNow: (trigger) => syncNow(trigger) });
      updateDrive(await runDrive(driveRef.current, event, services));
    } catch (error) {
      console.error("Drive sync flow failed", error);
      say({ from: "guide", text: "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function startDrive(direct: boolean) {
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    closeOtherCards();
    void sendDrive(direct ? { type: "START_DRIVE" } : { type: "START" });
  }

  function updateScheduleFlow(next: ScheduleFlowState) {
    scheduleFlowRef.current = next;
    setScheduleFlow(next);
    window.localStorage.setItem(SCHEDULE_FLOW_STORAGE_KEY, saveScheduleFlow(next));
  }

  async function sendScheduleFlow(event: ScheduleFlowEvent) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { runScheduleFlow } = await import("@/lib/guide/flow/schedule-flow");
      const services = { isEnabled: () => readSchedulePrefs().enabled, setEnabled: (on: boolean) => writeSchedulePrefs({ enabled: on }) };
      updateScheduleFlow(await runScheduleFlow(scheduleFlowRef.current, event, services));
    } catch (error) {
      console.error("Schedule flow failed", error);
      say({ from: "guide", text: "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function startScheduleFlow() {
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    closeOtherCards();
    void sendScheduleFlow({ type: "START" });
  }

  /** Starts a public lessons flow, first putting away the setup card so only one card is open. */
  function startCommunity(event: CommunityEvent) {
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    closeOtherCards();
    void sendCommunity(event);
  }

  function updateToolFlow(next: ToolState) {
    toolFlowRef.current = next;
    setToolFlow(next);
    window.localStorage.setItem(TOOL_STORAGE_KEY, saveTool(next));
  }

  async function sendToolFlow(event: ToolEvent) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { runToolFlow } = await import("@/lib/guide/tool-flow/tool-flow");
      const ports = { getStore: () => storeRef.current, setStore };
      const chatLessonId = event.type === "CHAT_START" ? event.lessonId : undefined;
      const services = {
        ports, listLessons: () => storeRef.current.lessons,
        ...(event.type === "SUBMIT_ENRICH_SELECTION" || (event.type === "CHAT_START" && event.mode === "enrich")
          ? await import("@/lib/guide/tool-flow/enrich-drafters").then((m) => m.enrichDrafters(() => storeRef.current.lessons.find((l) => l.id === (chatLessonId ?? toolFlowRef.current.lessonId))?.langPair))
          : {}),
        ...(event.type === "SUBMIT_CLEAN_SELECTION"
          ? await import("@/lib/guide/tool-flow/clean-drafters").then((m) => ({ cleanViaWorker: (text: string) => m.cleanDraftForSentence(text, () => storeRef.current.lessons.find((l) => l.id === (chatLessonId ?? toolFlowRef.current.lessonId))?.langPair) }))
          : {}),
      };
      const gen = toolGenRef.current;
      const before = toolFlowRef.current;
      // r2-C N1: a hung draft request must end — timeout puts the card back on its step
      // with a named error and a working Hủy, never an endless "Đang xử lý…".
      const next = await Promise.race([
        runToolFlow(toolFlowRef.current, event, services),
        delay(35000).then(() => { throw new Error("timeout"); }),
      ]).catch(async (error: unknown) => {
        if (gen !== toolGenRef.current) return before;
        if (error instanceof Error && error.message === "timeout") {
          say({ from: "guide", text: "Bản nháp chờ quá lâu nên mình đã dừng. Chưa ghi gì cả; bạn thử lại hoặc bấm Hủy trên thẻ." });
          return { ...before, error: "Quá chờ bản nháp (35 giây) nên đã dừng lần sinh này. Chưa ghi gì — bấm Sinh bản nháp lại hoặc Hủy." };
        }
        throw error;
      });
      if (gen !== toolGenRef.current) return;
      updateToolFlow(next);
      if (next.step === "done" && before.step !== "done") {
        say({ from: "guide", text: next.restored ? `Đã khôi phục bản cũ của “${next.lessonTitle || next.resultTitle}” (${next.resultCount} câu).` : (next.mode === "clean" ? `Đã dọn ${next.resultCount} câu của “${next.lessonTitle}”.` : next.mode === "enrich" ? `Đã ghi bản dịch mới cho ${next.resultCount} câu của “${next.lessonTitle}”.` : next.mode === "create" ? `Đã tạo bài “${next.resultTitle}” gồm ${next.resultCount} câu.` : `Đã tách/gộp câu của “${next.lessonTitle}”: ${next.oldCount} → ${next.resultCount} câu. Bản cũ vẫn khôi phục được bằng nút Hoàn tác trên thẻ.`) });
      }
    } catch (error) {
      console.error("Guide tool flow failed", error);
      say({ from: "guide", text: "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  /** Force-stops a running tool flow (r2-C N1): drops its late result and resets the card at once. */
  function forceCancelToolFlow() {
    toolGenRef.current += 1;
    busyRef.current = false;
    setBusy(false);
    updateToolFlow(INITIAL_TOOL);
    say({ from: "guide", text: "Đã dừng, chưa ghi gì." });
  }

  function closeOtherCards() {
    if (setupRef.current.step !== "idle") update(INITIAL_SETUP);
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
    if (toolFlowRef.current.step !== "idle") updateToolFlow(INITIAL_TOOL);
  }

  function startToolFlow(event: ToolEvent) {
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    closeOtherCards();
    void sendToolFlow(event);
  }

  /** Chat shortcut for resegment/enrich/clean (ADR 0161): resolve a lesson from the message itself
   *  (a quoted sentence from a lesson, its title, or the only lesson in the library), select it, and
   *  advance to the draft (enrich/clean) or summary (resegment) step so the user reviews and confirms
   *  there. Nothing is written before the existing confirmation step. When no lesson can be resolved,
   *  say so plainly and leave the lesson picker on the card for the user to choose by button. */
  async function startToolFromChat(start: Extract<ToolEvent, { type: "START_RESEGMENT" | "START_ENRICH" | "START_CLEAN" }>, rawText: string) {
    const lessons = storeRef.current.lessons;
    const { resolveChatLesson } = await import("@/lib/guide/flow/intents");
    const lesson = resolveChatLesson(lessons, rawText);
    if (!lesson) {
      say({ from: "guide", text: lessons.length
        ? "Chưa chọn được bài. Chọn một bài ở thẻ dưới đây, rồi bấm tiếp."
        : "Thư viện chưa có bài nào. Hãy tạo bài mới trước, rồi quay lại đây nhé." });
      startToolFlow(start);
      return;
    }
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    closeOtherCards();
    say({ from: "guide", text: `Đã chọn bài “${lesson.title}”. Xem bản nháp ở thẻ dưới; chưa ghi gì cho tới khi bạn xác nhận.` });
    // A just-finished flow (e.g. clicking “Xong”) may still hold busyRef; sendToolFlow drops events while busy, so wait it out (bounded).
    for (let attempt = 0; busyRef.current && attempt < 100; attempt++) await delay(50);
    // One CHAT_START event runs START+SELECT+auto-advance inside the lazy tool-flow chunk (ADR 0161 perf note).
    const mode = start.type === "START_RESEGMENT" ? "resegment" : start.type === "START_ENRICH" ? "enrich" : "clean";
    await sendToolFlow({ type: "CHAT_START", mode, lessonId: lesson.id });
  }

  /** Every sent question first shows the thinking face for at least THINKING_MIN_MS (ADR 0026), whatever path answers it: guide, flow, or no match. The user's own bubble lands at once; the answer follows. The hold applies even with reduced motion: the bubble itself is static then (dots and entrances are already off via CSS), and seeing that the message landed is feedback, not decoration. */
  function ask(question: string, own = false) {
    const text = question.trim();
    if (!text || thinkingRef.current) return;
    if (own) {
      const next = nextOwnQuestionCount(ownQuestionsRef.current);
      ownQuestionsRef.current = next;
      setOwnQuestions(next);
      try { window.localStorage.setItem(OWN_QUESTIONS_KEY, String(next)); } catch { /* private mode */ }
    }
    setInput("");
    setFlowHidden(false);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    say({ from: "user", text });
    thinkingRef.current = true;
    setThinking(true);
    void (async () => {
      await delay(THINKING_MIN_MS);
      try { await runAsk(text, true); } finally {
        thinkingRef.current = false;
        setThinking(false);
      }
    })();
  }

  async function runAsk(text: string, userAlreadySaid: boolean) {
    const sayGuide = (message: Omit<Message, "id">) => (userAlreadySaid ? say(message) : say({ from: "user", text }, message));
    const sayUserOnly = () => {
      if (!userAlreadySaid) say({ from: "user", text });
    };
    const step = setupRef.current.step;
    const inCommunity = communityRef.current.step !== "idle";
    const inVault = vaultRef.current.step !== "idle";
    const inDrive = driveRef.current.step !== "idle";
    const inScheduleFlow = scheduleFlowRef.current.step !== "idle";
    const inToolFlow = toolFlowRef.current.step !== "idle";
    const inFlow = step !== "idle" || inCommunity || inVault || inDrive || inScheduleFlow || inToolFlow;

    const command = inFlow ? parseCommand(text) : null;
    if (command === "help") return sayGuide({ from: "guide", text: HELP });
    if (command === "cancel") {
      sayGuide({ from: "guide", text: inCommunity || inVault || inDrive || inScheduleFlow || inToolFlow ? "Đã dừng." : "Đã dừng việc cài Cloudflare." });
      return void (inVault ? sendVault({ type: "CANCEL" }) : inCommunity ? sendCommunity({ type: "CANCEL" }) : inDrive ? sendDrive({ type: "CANCEL" }) : inScheduleFlow ? sendScheduleFlow({ type: "CANCEL" }) : inToolFlow ? sendToolFlow({ type: "CANCEL" }) : sendSetup({ type: "CANCEL" }));
    }
    if (command === "back") {
      sayUserOnly();
      return void (inVault ? sendVault({ type: "CANCEL" }) : inCommunity ? sendCommunity({ type: "BACK" }) : inDrive ? sendDrive({ type: "CANCEL" }) : inScheduleFlow ? sendScheduleFlow({ type: "CANCEL" }) : inToolFlow ? sendToolFlow(toolFlowRef.current.step === "confirm" ? { type: "BACK_TO_COLLECT" } : { type: "CANCEL" }) : sendSetup({ type: "BACK" }));
    }
    if ((step === "url" || (step === "failed" && setupRef.current.path !== "script")) && isWorkerAddress(text)) {
      sayUserOnly();
      return void sendSetup({ type: "SET_URL", url: text });
    }
    const { matchBackupIntent, matchCommunityIntent, matchCreateLessonIntent, matchDeviceTransferIntent, matchDriveSyncIntent, matchCleanIntent, matchEnrichIntent, matchResegmentIntent, matchScheduleIntent, matchVaultIntent, wantsScriptSetup, wantsStepByStepSetup } = await import("@/lib/guide/flow/intents");
    if (wantsScriptSetup(text)) {
      sayUserOnly();
      return startSetupScript();
    }
    if (wantsStepByStepSetup(text)) {
      sayUserOnly();
      return startSetup();
    }
    // Bare lesson-JSON paste (optionally fenced) is itself the intent: route it to
    // the create-JSON draft, never guide retrieval or plain-text line-splitting.
    const { detectLessonJson } = await import("@/lib/lessons");
    const pastedJson = detectLessonJson(text);
    if (pastedJson) {
      sayUserOnly();
      say({ from: "guide", text: "Mình nhận ra đây là JSON bài học. Đang mở bản nháp để bạn xem và xác nhận — chưa ghi gì cả." });
      if (toolFlowRef.current.step === "collect" && toolFlowRef.current.mode === "create") {
        await sendToolFlow({ type: "SUBMIT_CREATE_JSON", json: pastedJson });
        return;
      }
      startToolFlow({ type: "START_CREATE", source: "json" });
      for (let attempt = 0; busyRef.current && attempt < 100; attempt++) await delay(50);
      await sendToolFlow({ type: "SUBMIT_CREATE_JSON", json: pastedJson });
      return;
    }
    if (matchCreateLessonIntent(text)) {
      sayUserOnly();
      const lower = text.toLowerCase();
      const source = /language reactor/.test(lower) ? "language-reactor" : /(video|âm thanh|phụ đề)/.test(lower) ? "video" : undefined;
      return startToolFlow(source ? { type: "START_CREATE", source } : { type: "START_CREATE" });
    }
    if (matchResegmentIntent(text)) {
      sayUserOnly();
      return void startToolFromChat({ type: "START_RESEGMENT" }, text);
    }
    if (matchEnrichIntent(text)) {
      sayUserOnly();
      return void startToolFromChat({ type: "START_ENRICH" }, text);
    }
    if (matchCleanIntent(text)) {
      sayUserOnly();
      return void startToolFromChat({ type: "START_CLEAN" }, text);
    }
    if (matchVaultIntent(text)) {
      sayUserOnly();
      return startVault();
    }
    if (matchScheduleIntent(text)) {
      sayUserOnly();
      return startScheduleFlow();
    }
    if (matchDeviceTransferIntent(text)) {
      // R3 HIGH: a device-transfer question gets the backup guide page only — no flow, no other-page retrieval.
      // AI passages still come from that page's own text (answerPassages ranks it first), so the grounded summary stays.
      sayUserOnly();
      const backupPage = await guidePageByTitle("Sao lưu và chuyển bài sang máy khác");
      if (backupPage) {
        const passages = aiGuideAvailable() ? (await answerPassages(text)).filter((passage) => passage.pageId === backupPage.id) : [];
        const guideId = nextId.current + (userAlreadySaid ? 0 : 1);
        sayGuide({ from: "guide", text: "Chuyển bài sang máy khác đây — làm theo các bước trong hướng dẫn này:", pages: [backupPage], ai: passages.length ? { state: "pending" } : undefined });
        playChime();
        if (passages.length) void writeAiAnswer(guideId, text, passages);
      } else sayGuide({ from: "guide", text: "Mình chưa có hướng dẫn cho câu này. Bạn thử chọn một chủ đề ở trên, hoặc hỏi bằng từ khác." });
      return;
    }
    const driveIntent = matchDriveSyncIntent(text);
    if (driveIntent && !DRIVE_CONFIGURED) {
      sayUserOnly();
      const backupPage = await guidePageByTitle("Sao lưu và chuyển bài sang máy khác");
      sayGuide({ from: "guide", text: "Chưa cấu hình Drive. Sao lưu trong Cài đặt để chuyển máy:", pages: backupPage ? [backupPage] : undefined });
      return;
    }
    if (driveIntent) {
      sayUserOnly();
      return startDrive(driveIntent === "drive");
    }
    if (matchBackupIntent(text)) {
      // V5: a typed backup command lands on the Sao lưu guide (its action opens Cài đặt sao lưu), not "no guide".
      sayUserOnly();
      const backupPage = await guidePageByTitle("Sao lưu và chuyển bài sang máy khác");
      if (backupPage) { sayGuide({ from: "guide", text: "Sao lưu đây:", pages: [backupPage] }); playChime(); return; }
    }
    const intent = matchCommunityIntent(text);
    if (intent) {
      sayUserOnly();
      // r2-C V1/N3: without a Directory the community feature cannot run — don't invite
      // the learner into a dead-end card. Offer the real next action (install step-by-step).
      if (!directoryUrl()) {
        // r4-C V1b: skip the offer card — the typed community intent starts the install flow directly, with one line saying why. Configured users still search for real below.
        sayGuide({ from: "guide", text: "Chưa có Worker/Directory cộng đồng nào được cấu hình nên chưa tìm bài cộng đồng được — mình bắt đầu cài từng bước cùng bạn ngay đây:" });
        return startSetup();
      }
      if (intent === "publish") return startCommunity({ type: "START_PUBLISH" });
      if (intent === "unpublish") return startCommunity({ type: "START_UNPUBLISH" });
      const { q, level } = parseSearchQuery(text);
      return startCommunity({ type: "START_SEARCH", query: q, level });
    }

    // r2-C N2: video/Language Reactor topics open the create card WITH their source named,
    // so the card doesn't pretend video import is just pasting text.
    if (text === "Tạo bài từ video hoặc file âm thanh" || text === "Nhập bài từ Language Reactor và phụ đề ở tab khác") {
      sayUserOnly();
      return startToolFlow({ type: "START_CREATE", source: text.includes("Language Reactor") ? "language-reactor" : "video" });
    }
    // The community topic page stays out of answers until a Directory exists (r2-C N3).
    // A title click, a topic chip or a related chip sends the exact title: that one page then opens in full.
    const titled = await guidePageByTitle(text);
    const rawFound = titled ? [titled] : await answerGuide(text, 4);
    const found = directoryUrl() ? rawFound : rawFound.filter((page) => page.id !== "community");
    if (titled && titled.id === "community" && !directoryUrl()) {
      sayGuide({ from: "guide", text: "Bài cộng đồng cần một Worker có Directory do chính bạn cài. Cài từng bước cùng mình thì xong sẽ tìm/đăng được ngay:", offerSetup: true });
      return;
    }
    // The model sees only the passages behind the cards, and only when the learner's Worker has AI turned on (ADR 0017).
    const passages = found.length && aiGuideAvailable() ? await answerPassages(text) : [];
    const suggestionsAll = await relatedGuide(text, found.map((page) => page.id));
    const suggestions = directoryUrl() ? suggestionsAll : suggestionsAll.filter((page) => page.id !== "community");
    const guideId = nextId.current + (userAlreadySaid ? 0 : 1);
    sayGuide(found.length
      ? { from: "guide", text: found.length > 1 ? "Mình tìm thấy mấy hướng dẫn này. Bấm một tựa để xem:" : "Mình tìm thấy hướng dẫn này:", pages: found, suggestions, offerSetup: found.some((page) => page.id === "cloud-voice"), ai: passages.length ? { state: "pending" } : undefined }
      : { from: "guide", text: "Mình chưa có hướng dẫn cho câu này. Bạn thử chọn một chủ đề ở trên, hoặc hỏi bằng từ khác.", suggestions });
    if (found.length) playChime();
    if (passages.length) void writeAiAnswer(guideId, text, passages);
  }

  /** Adds the model's short answer above the guide when it is good. The thinking face shows for at least THINKING_MIN_MS, and a checked answer then appears word by word (ADR 0026). Any failure names itself and offers a retry. */
  async function writeAiAnswer(messageId: number, question: string, passages: Passage[]) {
    const reduced = prefersReducedMotion();
    // The thinking face stays at least THINKING_MIN_MS, however fast the Worker answers.
    const [result] = await Promise.all([askGuideModel(question, passages), delay(reduced ? 0 : THINKING_MIN_MS)]);
    const setAi = (ai: AiAnswer) => setMessages((current) => current.map((message) => (message.id !== messageId ? message : { ...message, ai })));
    if (!result) {
      setAi({ state: "error", question, passages });
      return;
    }
    const sources = [...new Set(passages.filter((passage) => result.used.includes(passage.id)).map((passage) => passage.title))];
    if (reduced) {
      setAi({ state: "done", text: result.answer, sources, complete: true });
      playChime();
      return;
    }
    const words = result.answer.split(/\s+/).filter(Boolean);
    const ticks = 25;
    const step = Math.max(1, Math.ceil(words.length / ticks));
    for (let shown = step; shown < words.length; shown += step) {
      setAi({ state: "done", text: words.slice(0, shown).join(" "), sources, complete: false });
      await delay(24);
    }
    setAi({ state: "done", text: result.answer, sources, complete: true });
    playChime();
  }

  /** Tries the AI summary again for the same guide bubble. */
  function retryAi(message: Message) {
    if (message.ai?.state !== "error") return;
    const { question, passages } = message.ai;
    setMessages((current) => current.map((item) => (item.id !== message.id ? item : { ...item, ai: { state: "pending" } })));
    void writeAiAnswer(message.id, question, passages);
  }

  /** Starts the Cloudflare flow, or shows the card again when the learner is already part-way through. */
  function startSetup() {
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
    if (toolFlowRef.current.step !== "idle") updateToolFlow(INITIAL_TOOL);
    const step = setupRef.current.step;
    if (step === "idle" || step === "done" || step === "failed") void sendSetup({ type: "START" });
  }

  /** Starts the script path directly, skipping the method choice. */
  function startSetupScript() {
    setOpen(true);
    setContextLabel(guideScreenLabel(pathnameRef.current, uiLang));
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
    if (toolFlowRef.current.step !== "idle") updateToolFlow(INITIAL_TOOL);
    const step = setupRef.current.step;
    if (step === "idle" || step === "done" || step === "failed") void sendSetup({ type: "START_SCRIPT" });
  }

  useEffect(() => {
    // Saved state exists only in the browser, so it is read after the first render to match the server's HTML.
    queueMicrotask(() => {
      const loaded = loadSetup(window.localStorage.getItem(SETUP_STORAGE_KEY));
      update(loaded.state);
      if (loaded.reset) say({ from: "guide", text: "App vừa cập nhật, nên phần cài Cloudflare quay về đầu. Các cài đặt đã lưu vẫn còn nguyên." });
      const saved = loadCommunity(window.localStorage.getItem(COMMUNITY_STORAGE_KEY));
      communityRef.current = saved.state;
      setCommunity(saved.state);
      const savedVault = loadVault(window.localStorage.getItem(VAULT_STORAGE_KEY));
      vaultRef.current = savedVault.state;
      setVault(savedVault.state);
      const savedDrive = loadDrive(window.localStorage.getItem(DRIVE_STORAGE_KEY));
      driveRef.current = savedDrive.state;
      setDrive(savedDrive.state);
      const savedScheduleFlow = loadScheduleFlow(window.localStorage.getItem(SCHEDULE_FLOW_STORAGE_KEY));
      scheduleFlowRef.current = savedScheduleFlow.state;
      setScheduleFlow(savedScheduleFlow.state);
      const savedToolFlow = loadTool(window.localStorage.getItem(TOOL_STORAGE_KEY));
      toolFlowRef.current = savedToolFlow.state;
      setToolFlow(savedToolFlow.state);
      setOwnQuestions(parseOwnQuestionCount(window.localStorage.getItem(OWN_QUESTIONS_KEY)));
      ownQuestionsRef.current = parseOwnQuestionCount(window.localStorage.getItem(OWN_QUESTIONS_KEY));
      const sound = window.localStorage.getItem(SOUND_STORAGE_KEY) !== "0";
      soundRef.current = sound;
      setSoundOn(sound);
    });
    const onGuide = (event: Event) => {
      const detail = (event as CustomEvent<{ query?: string; flow?: string; json?: string }>).detail;
      const query = detail?.query;
      setShowMoreActions(false);
      setShowAllTopics(false);
      setFlowHidden(setupRef.current.step !== "idle" || communityRef.current.step !== "idle" || vaultRef.current.step !== "idle" || driveRef.current.step !== "idle" || scheduleFlowRef.current.step !== "idle" || toolFlowRef.current.step !== "idle");
      setOpen(true);
      if (detail?.flow === "create-json") {
        startToolFlow({ type: "START_CREATE", source: "json" });
        if (detail.json) void (async () => { for (let a = 0; busyRef.current && a < 100; a++) await delay(50); await sendToolFlow({ type: "SUBMIT_CREATE_JSON", json: detail.json as string }); })();
        return;
      }
      if (query) ask(query);
    };
    window.addEventListener(GUIDE_EVENT, onGuide);
    return () => window.removeEventListener(GUIDE_EVENT, onGuide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  // The "Đăng bài" chip shows only when the saved Worker says it can publish.
  useEffect(() => {
    if (!open) return;
    const config = readCloudConfig();
    if (!config.url || !config.key) return;
    let live = true;
    publishReadiness().then((value) => { if (live) setCanPublish(value === "ok"); });
    return () => { live = false; };
  }, [open]);

  // Guide pages (pages.json) load lazily with the assistant, not in the home initial JS.
  useEffect(() => {
    if (!open || guidePages.length) return;
    let live = true;
    void loadGuidePages().then((pages) => { if (live) setGuidePages(pages); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    lastScrolledRef.current = 0;
    lastFlowRef.current = "";
    // Reopening a carried conversation lands on its last message, once (ADR 0154);
    // a fresh chat still starts at the greeting via the scroll effect below.
    const frame = requestAnimationFrame(() => {
      const list = listRef.current;
      if (!list || (!messages.length && setup.step === "idle" && community.step === "idle" && vault.step === "idle" && drive.step === "idle" && scheduleFlow.step === "idle" && toolFlow.step === "idle")) return;
      lastScrolledRef.current = messages[messages.length - 1]?.id ?? 0;
      list.scrollTo({ top: list.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // While the sheet is open the page behind must not scroll or chain touches
  // (ADR 0153): pin the body at the current scroll offset (iOS-safe) and
  // restore scroll and styles on close/unmount. The conversation list is
  // then the only scroll region — see overscroll-behavior on .guide-list.
  useEffect(() => {
    if (!open) return;
    const { body, documentElement: html } = document;
    const scrollY = window.scrollY;
    const prev = {
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
      bodyOverflow: body.style.overflow,
      htmlOverflow: html.style.overflow,
    };
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    return () => {
      body.style.position = prev.bodyPosition;
      body.style.top = prev.bodyTop;
      body.style.width = prev.bodyWidth;
      body.style.overflow = prev.bodyOverflow;
      html.style.overflow = prev.htmlOverflow;
      window.scrollTo(0, scrollY);
    };
  }, [open]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || !open) return;
    // A fresh chat starts at the top so the greeting and the actions are seen.
    const fresh = messages.length === 0 && setup.step === "idle" && community.step === "idle" && vault.step === "idle" && drive.step === "idle" && scheduleFlow.step === "idle" && toolFlow.step === "idle";
    if (fresh) {
      lastScrolledRef.current = 0;
      lastFlowRef.current = "";
      list.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    // Land on the TOP of the newest answer, so a long reply reads from its first line. Later updates to that same message (the AI answer appearing word by word) and flow step changes must not yank the scroll away again.
    const scrollToEl = (el: HTMLElement) => {
      const top = el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 8;
      list.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    };
    const newest = messages[messages.length - 1];
    const flowCard = list.querySelector<HTMLElement>(".guide-bubble.flow");
    if (flowCard && lastFlowRef.current !== "flow") {
      lastFlowRef.current = "flow";
      if (newest) lastScrolledRef.current = newest.id;
      scrollToEl(flowCard);
      return;
    }
    if (!flowCard) lastFlowRef.current = "";
    if (!newest || newest.id === lastScrolledRef.current) return;
    lastScrolledRef.current = newest.id;
    const el = list.querySelector<HTMLElement>(`[data-message-id="${newest.id}"]`);
    if (el) scrollToEl(el);
  }, [messages, open, setup, community, vault, drive, scheduleFlow, toolFlow]);

  // The question box grows with its text, up to the CSS max height.
  useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  }, [input, open]);

  // VĐ-9/R3: fade while more content sits below. A sentinel at the list end is observed
  // directly, so the cue tracks even the smooth scroll landing on the newest answer
  // (the previous measure-before-scroll ran at the pre-scroll position and hid the fade).
  useEffect(() => {
    const el = listRef.current;
    if (!el || !open) return;
    setListScrolledTop(el.scrollTop > 4);
    const sentinel = el.querySelector<HTMLElement>("[data-guide-list-end]");
    if (!sentinel) { setListScrollable(el.scrollHeight > el.clientHeight + 4 && el.scrollTop + el.clientHeight < el.scrollHeight - 4); return; }
    const observer = new IntersectionObserver(([entry]) => setListScrollable(!entry.isIntersecting), { root: el });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [messages, open, setup, community, vault, drive, scheduleFlow, toolFlow]);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    queueMicrotask(() => setMicSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition)));
    return () => listenRef.current?.cancel();
  }, []);

  // Settings r3-A R3-1: while the page scrolls under it, the pill shrinks to an
  // icon-only circle so it cannot cover switch/control clusters at the right edge
  // (position and tabbar clearance unchanged); it regains its label back at the top.
  useEffect(() => {
    const update = () => setPillShrunk(window.scrollY > 120);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  const guideDialogRef = useDialogFocus(open, () => setOpen(false));

  // Keyboard avoidance (audit B-mobile #7): lift the sheet by the visual-viewport inset.
  useEffect(() => {
    if (!open) return;
    const panel = guideDialogRef.current, vv = window.visualViewport;
    if (!panel || !vv) return;
    const update = () => {
      panel.style.setProperty("--kt-vv-inset", `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
      const keyboard = vv.height < window.innerHeight - 4;
      // r2-B N3: only when a keyboard shrinks the visual viewport, clamp the sheet to it
      // (never above the viewport top); otherwise leave the CSS height cap in charge.
if (keyboard) {
        panel.style.top = `${Math.max(0, vv.offsetTop)}px`;
        panel.style.bottom = "auto";
        panel.style.maxHeight = `calc(${vv.height}px - var(--kt-space-3, 12px) * 2)`;
      } else {
        panel.style.top = "";
        panel.style.bottom = "";
        panel.style.maxHeight = "";
      }
    };
    update();
    vv.onresize = update; vv.onscroll = update;
    return () => { vv.onresize = vv.onscroll = null; panel.style.removeProperty("--kt-vv-inset"); panel.style.maxHeight = ""; panel.style.top = ""; panel.style.bottom = ""; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** One-shot voice input (ADR 0058): hears one utterance via the app's existing listen(), fills the box, never sends. */
  async function toggleVoice() {
    if (listening) { listenRef.current?.cancel(); return; }
    setVoiceNotice("");
    setListening(true);
    try {
      const { listen } = await import("@/lib/listen");
      const session = listen({ lang: "vi-VN", allowNetwork: false, windowMs: 10000, settleEnds: true });
      listenRef.current = session;
      const outcome = await session.done;
      listenRef.current = null;
      if (outcome.heard) setInput((current) => appendTranscript(current, outcome.heard));
      if (outcome.error) setVoiceNotice(voiceErrorNotice(outcome.error));
      else if (!outcome.heard && !outcome.cancelled) setVoiceNotice(voiceErrorNotice(undefined, true));
      if (outcome.heard) inputRef.current?.focus();
    } catch (error) {
      console.error("Voice input failed", error);
      setVoiceNotice(voiceErrorNotice("unsupported"));
    } finally {
      setListening(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(input, true);
  }

  const fresh = messages.length === 0 && setup.step === "idle" && community.step === "idle" && vault.step === "idle" && drive.step === "idle" && scheduleFlow.step === "idle" && toolFlow.step === "idle";
  // ADR 0152: after the first answer the initial chip rows scroll away, so keep one
  // suggestion row pinned above the input (latest suggestions, else sample questions)
  // whenever no guided flow is running its own card.
  const anyFlow = setup.step !== "idle" || community.step !== "idle" || vault.step !== "idle" || drive.step !== "idle" || scheduleFlow.step !== "idle" || toolFlow.step !== "idle";
  const lastSuggestions = [...messages].reverse().find((message) => message.suggestions?.length)?.suggestions;
  // ADR 0152 dedupe (post-rebase): the pinned bar must never duplicate a button name
  // already rendered in the panel (in-bubble suggestion chips or guide-title buttons),
  // or role queries by name become ambiguous. Fall back to sample questions, and if
  // every candidate collides, keep the first sample question only.
  const visibleButtonNames = new Set<string>();
  for (const message of messages) {
    for (const page of message.suggestions ?? []) visibleButtonNames.add(page.title);
    if (message.pages && message.pages.length > 1) for (const page of message.pages) visibleButtonNames.add(page.title);
  }
  const barCandidates = lastSuggestions ?? ["Làm sao chuyển bài sang máy khác?", "Ôn câu khó là gì?"].map((title) => ({ title }));
  const dedupedBarChips = barCandidates.filter((page, index) => !visibleButtonNames.has(page.title) && barCandidates.findIndex((other) => other.title === page.title) === index);
  const sampleBarChips = ["Làm sao chuyển bài sang máy khác?", "Ôn câu khó là gì?"].map((title) => ({ title })).filter((page) => !visibleButtonNames.has(page.title));
  const barChips = dedupedBarChips.length ? dedupedBarChips : sampleBarChips.length ? sampleBarChips : [{ title: "Làm sao chuyển bài sang máy khác?" }];
  const graduated = isGraduated(ownQuestions) && !showBeginnerHelp;

  return (
    <>
      <button type="button" className={open ? "guide-fab guide-fab--open" : pillShrunk ? "guide-fab guide-fab--shrunk" : "guide-fab"} aria-label={open ? "Thu gọn trợ lý hướng dẫn" : "Mở trợ lý hướng dẫn"} aria-expanded={open} onClick={() => { if (open) { setOpen(false); return; } setShowMoreActions(false); setShowAllTopics(false); setFlowHidden(anyFlow); setOpen(true); }}>
          <BrandMark size={30} /><span className="guide-fab-label">{open ? "Đóng" : t(uiLang, "guide.fabLabel")}</span>
        </button>
      {open && (
        <>
          <div className="guide-scrim" data-testid="guide-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
          <section ref={guideDialogRef} className={fresh ? "guide-panel guide-panel--fresh" : "guide-panel"} role="dialog" aria-modal="true" aria-label="Trợ lý hướng dẫn">
          <div className="guide-head">
            <div className="guide-head-text">
              <strong>Trợ lý hướng dẫn</strong>
              {contextLabel && !fresh && <span className="guide-note guide-context" data-testid="guide-context" title={tx(uiLang, "guide.contextFrom", { label: contextLabel })} aria-label={tx(uiLang, "guide.contextFrom", { label: contextLabel })}>{contextLabel}</span>}
            </div>
            <span className="guide-head-actions">
              <button type="button" className="guide-sound" title="Âm thanh trả lời" aria-label={soundOn ? "Tắt âm thanh trả lời" : "Bật âm thanh trả lời"} aria-pressed={soundOn} onClick={toggleSound}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none" />
                  {soundOn ? <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.4 5.6a9 9 0 0 1 0 12.8" /></> : <><path d="m16 9 5 6" /><path d="m21 9-5 6" /></>}
                </svg>
                <span className="guide-sound-label">Âm thanh</span>
              </button>
              <button type="button" className="guide-close" aria-label="Đóng trợ lý" onClick={() => setOpen(false)}><Icon name="close" /></button>
            </span>
          </div>
          <div className={`guide-list${listScrollable ? " guide-list--fade" : ""}${listScrolledTop ? " guide-list--fade-top" : ""}`} ref={listRef} onScroll={(event) => { const el = event.currentTarget; setListScrollable(el.scrollHeight > el.clientHeight + 4 && el.scrollTop + el.clientHeight < el.scrollHeight - 4); setListScrolledTop(el.scrollTop > 4); }} onWheel={() => { const el = listRef.current; if (el) setListScrollable(el.scrollHeight > el.clientHeight + 4); }}>
            {!graduated && <p className="guide-bubble">{GREETING}</p>}
            {!isGraduated(ownQuestions) && <button type="button" className="link-btn guide-graduate-btn" data-testid="guide-graduate-now" onClick={() => { const next = graduateNow(ownQuestionsRef.current); ownQuestionsRef.current = next; setOwnQuestions(next); setShowBeginnerHelp(false); try { window.localStorage.setItem(OWN_QUESTIONS_KEY, String(next)); } catch { /* private mode */ } }}>{t(uiLang, "guide.graduateNow")}</button>}
            {graduated && <button type="button" className="link-btn guide-beginner-link" data-testid="guide-beginner-link" onClick={() => setShowBeginnerHelp(true)}>{t(uiLang, "guide.beginnerLink")}</button>}
            {(fresh || flowHidden) && (
              <>
                {flowHidden && anyFlow && (
                  <div className="guide-card" data-testid="guide-resume">
                    <p>Đang dở: {setup.step !== "idle" ? "Cài Cloudflare" : community.step !== "idle" ? "Bài cộng đồng" : drive.step !== "idle" ? "Đồng bộ" : "việc khác"}.</p>
                    <div className="card-actions">
                      <button type="button" className="btn primary" onClick={() => setFlowHidden(false)}>Tiếp tục…</button>
                      <button type="button" className="btn" onClick={() => { closeOtherCards(); setFlowHidden(false); }}>Hủy, không ghi</button>
                    </div>
                  </div>
                )}
                {!graduated && <>
                <p className="guide-note">Hỏi mẫu (xem hướng dẫn):</p>
                <div className="guide-chips">
                  {["Làm sao chuyển bài sang máy khác?", "Ôn câu khó là gì?"].map((question) => (
                    <button key={question} type="button" className="chip" onClick={() => ask(question)}>{question}</button>
                  ))}
                </div>
                <p className="guide-note">Làm ngay:</p>
                <div className="guide-chips">
                  {needsSetup && <button className="chip action" onClick={startSetup}>Cài giọng đám mây (miễn phí)</button>}
                  {directoryUrl() && <button className="chip action" onClick={() => startCommunity({ type: "START_SEARCH", query: "", level: "" })}>Tìm bài cộng đồng</button>}
                  {canPublish && <button className="chip action" onClick={() => startCommunity({ type: "START_PUBLISH" })}>Đăng bài</button>}
                  {DRIVE_CONFIGURED && <button className="chip action" onClick={() => startDrive(true)}>Đồng bộ Drive</button>}
                  <button className="chip action" data-testid="guide-player-tour-replay" onClick={() => { const lesson = store.lessons.find((item) => item.sample && item.pairs.length > 0) ?? store.lessons.find((item) => item.pairs.length > 0); if (lesson) { setOpen(false); openLesson(lesson); requestTourReplay(); } }}>{t(uiLang, "player.tourReplay")}</button>
                </div>
                {needsSetup && <p className="guide-note guide-cloud-note">Giọng đám mây miễn phí trong tài khoản Cloudflare của chính bạn (gói miễn phí khoảng 7.000 ký tự mỗi ngày) — không tốn phí với KwanTalk.</p>}
                <div className="guide-chips">
                  <button type="button" className="chip" aria-expanded={showMoreActions} onClick={() => setShowMoreActions((value) => !value)}>Việc khác</button>
                </div>
                {showMoreActions && (
                <div className="guide-chips">
                  {store.lessons.some((lesson) => lesson.published) && <button className="chip action" onClick={() => startCommunity({ type: "START_UNPUBLISH" })}>Gỡ bài đã đăng</button>}
                  <button className="chip action" onClick={startVault}>Ngăn bài theo ngôn ngữ</button>
                  <button className="chip action" onClick={startScheduleFlow}>Lịch ôn</button>
                  <button className="chip action" onClick={() => startToolFlow({ type: "START_CREATE" })}>Tạo bài từ văn bản</button>
                  <button className="chip action" onClick={() => void startToolFromChat({ type: "START_RESEGMENT" }, "")}>Tách/gộp câu trong bài</button>
                  <button className="chip action" onClick={() => void startToolFromChat({ type: "START_ENRICH" }, "")}>Dịch lại bản dịch trong bài</button>
                  <button className="chip action" onClick={() => void startToolFromChat({ type: "START_CLEAN" }, "")}>Dọn lặp từ trong bài</button>
                </div>
                )}
                <details className="guide-topics">
                  <summary>Chủ đề hướng dẫn — xem tất cả</summary>
                  <div className="chips">
                    {(showAllTopics ? guidePages : guidePages.slice(0, 6)).filter((page) => directoryUrl() || page.id !== "community").map((page) => <button key={page.id} className="chip" onClick={() => ask(page.title)}>{page.title}</button>)}
                    {!showAllTopics && guidePages.length > 6 && (
                      <button type="button" className="chip" onClick={() => setShowAllTopics(true)}>Xem thêm</button>
                    )}
                  </div>
                </details>
                </>}
              </>
            )}
            {messages.map((message) => (
              <div key={message.id} data-message-id={message.id} className={message.from === "user" ? "guide-bubble me" : "guide-bubble"}>
                <p>{message.from === "user" ? message.text : glossJargon(message.text, uiLang)}</p>
                {message.ai?.state === "pending" && (
                  <p className="guide-thinking" role="status">
                    <BrandMark size={28} />
                    <span className="guide-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span>Đang nhờ AI viết gọn từ hướng dẫn…</span>
                  </p>
                )}
                {message.ai?.state === "done" && (
                  <div className="guide-ai" data-testid="guide-ai-answer">
                    <p>{glossJargon(message.ai.text, uiLang)}{message.ai.complete ? null : <span className="guide-caret" aria-hidden="true">▍</span>}</p>
                    {message.ai.complete && <p className="guide-note">AI tóm tắt từ: {message.ai.sources.join(", ")}. AI có thể sai, hãy đối chiếu với hướng dẫn bên dưới.</p>}
                  </div>
                )}
                {message.ai?.state === "error" && (
                  <p className="guide-note guide-ai-error" role="status">
                    AI tóm tắt lỗi, xem hướng dẫn bên dưới.{" "}
                    <button type="button" className="link-btn" onClick={() => retryAi(message)}>Thử lại</button>
                  </p>
                )}
                {message.pages && message.pages.length > 1
                  ? (
                    <div className="guide-titles">
                      {message.pages.map((page) => (
                        <button key={page.id} type="button" className="guide-title" data-testid={`guide-${page.id}`} onClick={() => ask(page.title)}>{page.title}</button>
                      ))}
                    </div>
                  )
                  : message.pages?.map((page) => (
                    <article className="guide-card" key={page.id} data-testid={`guide-${page.id}`}>
                      <h4>{page.title}</h4>
                      <div className="card-actions">
                        {page.actions.map((action) => action.href.startsWith("/setup/")
                          ? <a key={action.href + action.label} className="btn" href={action.href} download>{action.label}</a>
                          : <Link key={action.href + action.label} className="btn" href={action.href} onClick={() => setOpen(false)}>{action.label}</Link>)}
                      </div>
                      <Body text={page.body} />
                    </article>
                  ))}
                {message.suggestions?.length ? (
                  <div className="guide-chips guide-suggestions">
                    {message.suggestions.map((page) => (
                      <button key={page.id} type="button" className="chip" onClick={() => ask(page.title)}>{page.title}</button>
                    ))}
                  </div>
                ) : null}
                {message.offerSetup && setup.step === "idle" && (
                  <div className="card-actions"><button className="btn" onClick={startSetup}>Cài từng bước cùng mình</button></div>
                )}
              </div>
            ))}
            {thinking && (
              <div className="guide-bubble guide-thinking" role="status">
                <BrandMark size={28} />
                <span className="guide-dots" aria-hidden="true"><i /><i /><i /></span>
                <span>Đang nghĩ…</span>
              </div>
            )}
            {busy && !thinking && (
              <div className="guide-bubble guide-thinking" role="status">
                <BrandMark size={28} />
                <span className="guide-dots" aria-hidden="true"><i /><i /><i /></span>
                <span>Đang xử lý…</span>
                {toolFlow.step !== "idle" && <button type="button" className="btn quiet" onClick={forceCancelToolFlow}>Hủy, không ghi</button>}
              </div>
            )}
            {community.step !== "idle" && (
              <div className="guide-bubble flow">
                <CommunityCard state={community} busy={busy} lessons={store.lessons} onEvent={(event) => void sendCommunity(event)} onSetup={startSetup} />
              </div>
            )}
            {setup.step !== "idle" && (
              <div className="guide-bubble flow">
                <SetupCard state={setup} busy={busy} appKey={appKey} onEvent={(event) => void sendSetup(event)} onGuideFirst={() => void (async () => { update(INITIAL_SETUP); const page = await guidePageByTitle("Cài giọng đám mây tiếng Anh"); if (page) say({ from: "guide", text: "Hướng dẫn đây:", pages: [page], offerSetup: true }); })()} />
              </div>
            )}
            {vault.step !== "idle" && (
              <div className="guide-bubble flow">
                <VaultCard state={vault} busy={busy} onEvent={(event) => void sendVault(event)} />
              </div>
            )}
            {drive.step !== "idle" && (
              <div className="guide-bubble flow">
                <DriveCard state={drive} host={{ busy, onEvent: (event) => void sendDrive(event) }} />
              </div>
            )}
            {scheduleFlow.step !== "idle" && (
              <div className="guide-bubble flow">
                <ScheduleCard state={scheduleFlow} busy={busy} onEvent={(event) => void sendScheduleFlow(event)} />
              </div>
            )}
            {toolFlow.step !== "idle" && (
              <div className="guide-bubble flow">
                <ToolCard state={toolFlow} host={{ busy, onEvent: (event) => void sendToolFlow(event), onForceCancel: forceCancelToolFlow, lessons: store.lessons, onOpenLesson: (lessonId) => { const lesson = storeRef.current.lessons.find((item) => item.id === lessonId); if (lesson) { setOpen(false); openLesson(lesson); } } }} />
              </div>
            )}
            <div data-guide-list-end aria-hidden="true" />
          </div>
          {!fresh && !anyFlow && !graduated && (
            <div className="guide-chips guide-suggestions-bar" data-testid="guide-suggestions-bar">
              <span className="guide-note guide-suggestions-label">Hỏi tiếp:</span>
              {barChips.map((page) => (
                <button key={page.title} type="button" className="chip" onClick={() => ask(page.title)}>{page.title}</button>
              ))}
            </div>
          )}
          {graduated && lastSuggestions && !anyFlow && (
            <div className="guide-chips guide-suggestions-bar" data-testid="guide-suggestions-bar">
              <span className="guide-note guide-suggestions-label">Hỏi tiếp:</span>
              {barChips.map((page) => (
                <button key={page.title} type="button" className="chip" onClick={() => ask(page.title)}>{page.title}</button>
              ))}
            </div>
          )}
          {voiceNotice && <p className="guide-note guide-voice-notice" role="status">{voiceNotice}</p>}
          <form className="guide-form" onSubmit={submit}>
            <textarea
              ref={inputRef}
              data-autofocus
              aria-label="Câu hỏi cho trợ lý"
              className="input guide-input"
              rows={1}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  ask(inputRef.current?.value ?? input, true);
                }
              }}
              placeholder="Hỏi trợ lý…"
            />
            {micSupported && (
              <button type="button" className="guide-mic" aria-label={listening ? "Dừng nghe" : t(uiLang, "guide.micAria")} title={t(uiLang, "guide.micAria")} aria-pressed={listening} onClick={() => void toggleVoice()}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" />
                </svg>
                <span className="guide-mic-label">{t(uiLang, "guide.micLabel")}</span>
              </button>
            )}
            <button className="guide-send" type="submit" aria-label={t(uiLang, "guide.sendAria")} title={t(uiLang, "guide.sendAria")} disabled={!input.trim()}><span aria-hidden="true">↑</span><span className="guide-send-label">{t(uiLang, "guide.sendLabel")}</span></button>
          </form>
          <p className="guide-note guide-key-hint">Enter để gửi · Shift+Enter xuống dòng</p>
          </section>
        </>
      )}
    </>
  );
}

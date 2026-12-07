"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { GUIDE_PAGES, GuidePage, answerGuide, answerPassages } from "@/lib/guide/search";
import { aiGuideAvailable, askGuideModel } from "@/lib/guide/ai-guide";
import type { Passage } from "@/lib/guide/passages";
import { parseCommand } from "@/lib/guide/flow/commands";
import { COMMUNITY_STORAGE_KEY, loadCommunity, saveCommunity } from "@/lib/guide/flow/community-storage";
import { type CommunityEvent, type CommunityState, INITIAL_COMMUNITY } from "@/lib/guide/flow/community-types";
import { matchCommunityIntent, matchDriveSyncIntent, matchScheduleIntent, matchVaultIntent, wantsScriptSetup, wantsStepByStepSetup } from "@/lib/guide/flow/intents";
import { VAULT_STORAGE_KEY, loadVault, saveVault } from "@/lib/guide/flow/vault-storage";
import { INITIAL_VAULT, type VaultEvent, type VaultState } from "@/lib/guide/flow/vault-flow";
import { readVaultPrefs, writeVaultPrefs } from "@/lib/vaults";
import { DRIVE_STORAGE_KEY, loadDrive, saveDrive } from "@/lib/guide/flow/drive-storage";
import { INITIAL_DRIVE, type DriveEvent, type DriveState } from "@/lib/guide/flow/drive-flow";
import { readSyncPreferences, writeSyncPreferences } from "@/lib/sync";
import { SCHEDULE_FLOW_STORAGE_KEY, loadScheduleFlow, saveScheduleFlow } from "@/lib/guide/flow/schedule-storage";
import { INITIAL_SCHEDULE_FLOW, type ScheduleFlowEvent, type ScheduleFlowState } from "@/lib/guide/flow/schedule-flow";
import { readSchedulePrefs, writeSchedulePrefs } from "@/lib/review-schedule";
import { isDriveOriginSupported, isGoogleDriveConfigured, signInWithGoogle, getDriveToken } from "@/lib/drive/auth";
import { ensureDriveFolders } from "@/lib/drive/drive";
import { browserCommunityServices, browserSetupServices, readAppKey } from "@/lib/guide/flow/services";
import { SETUP_STORAGE_KEY, loadSetup, saveSetup } from "@/lib/guide/flow/storage";
import { INITIAL_SETUP, type SetupEvent, type SetupState, isWorkerAddress } from "@/lib/guide/flow/types";
import { parseSearchQuery } from "@/lib/community";
import { publishReadiness } from "@/lib/community-api";
import { readCloudConfig } from "@/lib/speech/cloud";
import { CommunityCard } from "./guide-community-card";
import { VaultCard } from "./guide-vault-card";
import { DriveCard } from "./guide-drive-card";
import { ScheduleCard } from "./guide-schedule-card";
import { SetupCard } from "./guide-setup-card";
import { useLessons } from "./providers";

type AiAnswer = { state: "pending" } | { state: "done"; text: string; sources: string[] };
type Message = { id: number; from: "user" | "guide"; text: string; pages?: GuidePage[]; offerSetup?: boolean; ai?: AiAnswer };

export const GUIDE_EVENT = "kwankii:guide";
const GREETING = "Chào bạn. Hỏi mình cách dùng các tính năng của app, ví dụ cài giọng đám mây, sao lưu bài hay cài app lên điện thoại.";
const HELP = "Trong lúc cài Cloudflare, bạn có thể gõ: “hủy” để dừng, “quay lại” để lùi một bước. Bạn cũng có thể bấm các nút trên thẻ.";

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
  const [canPublish, setCanPublish] = useState(false);
  const { store, setStore, patchLesson, syncNow } = useLessons();
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  // The listener below is registered once, so it reads the live state through refs.
  const setupRef = useRef(setup);
  const communityRef = useRef(community);
  const vaultRef = useRef(vault);
  const driveRef = useRef(drive);
  const scheduleFlowRef = useRef(scheduleFlow);
  const busyRef = useRef(false);
  const storeRef = useRef(store);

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
    if (setupRef.current.step !== "idle") update(INITIAL_SETUP);
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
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
      const { runDrive } = await import("@/lib/guide/flow/drive-flow");
      const services = {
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
        syncNow: async () => { await syncNow(); },
      };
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
    if (setupRef.current.step !== "idle") update(INITIAL_SETUP);
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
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
    if (setupRef.current.step !== "idle") update(INITIAL_SETUP);
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
    void sendScheduleFlow({ type: "START" });
  }

  /** Starts a public lessons flow, first putting away the setup card so only one card is open. */
  function startCommunity(event: CommunityEvent) {
    setOpen(true);
    if (setupRef.current.step !== "idle") update(INITIAL_SETUP);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
    void sendCommunity(event);
  }

  function ask(question: string) {
    const text = question.trim();
    if (!text) return;
    setInput("");
    const step = setupRef.current.step;
    const inCommunity = communityRef.current.step !== "idle";
    const inVault = vaultRef.current.step !== "idle";
    const inDrive = driveRef.current.step !== "idle";
    const inScheduleFlow = scheduleFlowRef.current.step !== "idle";
    const inFlow = step !== "idle" || inCommunity || inVault || inDrive || inScheduleFlow;

    const command = inFlow ? parseCommand(text) : null;
    if (command === "help") return say({ from: "user", text }, { from: "guide", text: HELP });
    if (command === "cancel") {
      say({ from: "user", text }, { from: "guide", text: inCommunity || inVault || inDrive || inScheduleFlow ? "Đã dừng." : "Đã dừng việc cài Cloudflare." });
      return void (inVault ? sendVault({ type: "CANCEL" }) : inCommunity ? sendCommunity({ type: "CANCEL" }) : inDrive ? sendDrive({ type: "CANCEL" }) : inScheduleFlow ? sendScheduleFlow({ type: "CANCEL" }) : sendSetup({ type: "CANCEL" }));
    }
    if (command === "back") {
      say({ from: "user", text });
      return void (inVault ? sendVault({ type: "CANCEL" }) : inCommunity ? sendCommunity({ type: "BACK" }) : inDrive ? sendDrive({ type: "CANCEL" }) : inScheduleFlow ? sendScheduleFlow({ type: "CANCEL" }) : sendSetup({ type: "BACK" }));
    }
    if ((step === "url" || (step === "failed" && setupRef.current.path !== "script")) && isWorkerAddress(text)) {
      say({ from: "user", text });
      return void sendSetup({ type: "SET_URL", url: text });
    }
    if (wantsScriptSetup(text)) {
      say({ from: "user", text });
      return startSetupScript();
    }
    if (wantsStepByStepSetup(text)) {
      say({ from: "user", text });
      return startSetup();
    }
    if (matchVaultIntent(text)) {
      say({ from: "user", text });
      return startVault();
    }
    if (matchScheduleIntent(text)) {
      say({ from: "user", text });
      return startScheduleFlow();
    }
    const driveIntent = matchDriveSyncIntent(text);
    if (driveIntent) {
      say({ from: "user", text });
      return startDrive(driveIntent === "drive");
    }
    const intent = matchCommunityIntent(text);
    if (intent) {
      say({ from: "user", text });
      if (intent === "publish") return startCommunity({ type: "START_PUBLISH" });
      if (intent === "unpublish") return startCommunity({ type: "START_UNPUBLISH" });
      const { q, level } = parseSearchQuery(text);
      return startCommunity({ type: "START_SEARCH", query: q, level });
    }

    const found = answerGuide(text);
    // The model sees only the passages behind the cards, and only when the learner's Worker has AI turned on (ADR 0017).
    const passages = found.length && aiGuideAvailable() ? answerPassages(text) : [];
    const guideId = nextId.current + 1;
    say({ from: "user", text }, found.length
      ? { from: "guide", text: "Mình tìm thấy hướng dẫn này:", pages: found.slice(0, 2), offerSetup: found.some((page) => page.id === "cloud-voice"), ai: passages.length ? { state: "pending" } : undefined }
      : { from: "guide", text: "Mình chưa có hướng dẫn cho câu này. Bạn thử chọn một chủ đề ở trên, hoặc hỏi bằng từ khác." });
    if (passages.length) void writeAiAnswer(guideId, text, passages);
  }

  /** Adds the model's short answer above the cards when it is good. Otherwise the cards stand alone and nothing says why. */
  async function writeAiAnswer(messageId: number, question: string, passages: Passage[]) {
    const result = await askGuideModel(question, passages);
    const sources = result ? [...new Set(passages.filter((passage) => result.used.includes(passage.id)).map((passage) => passage.title))] : [];
    setMessages((current) => current.map((message) => (message.id !== messageId ? message : { ...message, ai: result ? { state: "done", text: result.answer, sources } : undefined })));
  }

  /** Starts the Cloudflare flow, or shows the card again when the learner is already part-way through. */
  function startSetup() {
    setOpen(true);
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
    const step = setupRef.current.step;
    if (step === "idle" || step === "done" || step === "failed") void sendSetup({ type: "START" });
  }

  /** Starts the script path directly, skipping the method choice. */
  function startSetupScript() {
    setOpen(true);
    if (communityRef.current.step !== "idle") updateCommunity(INITIAL_COMMUNITY);
    if (vaultRef.current.step !== "idle") updateVault(INITIAL_VAULT);
    if (driveRef.current.step !== "idle") updateDrive(INITIAL_DRIVE);
    if (scheduleFlowRef.current.step !== "idle") updateScheduleFlow(INITIAL_SCHEDULE_FLOW);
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
    });
    const onGuide = (event: Event) => {
      const query = (event as CustomEvent<{ query?: string }>).detail?.query;
      setOpen(true);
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

  useEffect(() => {
    // A fresh chat starts at the top so the greeting and the actions are seen; once something happens, follow the newest part.
    const fresh = messages.length === 0 && setup.step === "idle" && community.step === "idle" && vault.step === "idle" && drive.step === "idle" && scheduleFlow.step === "idle";
    listRef.current?.scrollTo({ top: fresh ? 0 : listRef.current.scrollHeight });
  }, [messages, open, setup, community, vault, drive, scheduleFlow]);

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(input);
  }

  return (
    <>
      {!open && (
        <button type="button" className="guide-fab-row" aria-label="Mở trợ lý hướng dẫn" onClick={() => setOpen(true)}>
          <span className="guide-pill-label">Trợ lý<i className="guide-dot" aria-hidden="true" /></span>
          <span className="guide-fab" aria-hidden="true">?</span>
        </button>
      )}
      {open && (
        <section className="guide-panel" role="dialog" aria-label="Trợ lý hướng dẫn">
          <div className="guide-head">
            <strong>Trợ lý hướng dẫn</strong>
            <button type="button" className="guide-close" aria-label="Đóng trợ lý" onClick={() => setOpen(false)}>✕</button>
          </div>
          <div className="guide-list" ref={listRef}>
            <p className="guide-bubble">{GREETING}</p>
            {messages.length === 0 && setup.step === "idle" && community.step === "idle" && vault.step === "idle" && drive.step === "idle" && scheduleFlow.step === "idle" && (
              <>
                <p className="guide-note">Gửi câu hỏi mẫu:</p>
                <div className="guide-chips">
                  {["Làm sao chuyển bài sang máy khác?", "Cài giọng đám mây miễn phí", "Ôn câu khó là gì?"].map((question) => (
                    <button key={question} type="button" className="chip" onClick={() => ask(question)}>{question}</button>
                  ))}
                </div>
              </>
            )}
            <div className="guide-chips">
              {needsSetup && setup.step === "idle" && <button className="chip action" onClick={startSetup}>Cài Cloudflare từng bước</button>}
              <button className="chip action" onClick={() => startCommunity({ type: "START_SEARCH", query: "", level: "" })}>Tìm bài cộng đồng</button>
              {canPublish && <button className="chip action" onClick={() => startCommunity({ type: "START_PUBLISH" })}>Đăng bài</button>}
              {store.lessons.some((lesson) => lesson.published) && <button className="chip action" onClick={() => startCommunity({ type: "START_UNPUBLISH" })}>Gỡ bài đã đăng</button>}
              <button className="chip action" onClick={startVault}>Ngăn bài theo ngôn ngữ</button>
              <button className="chip action" onClick={() => startDrive(true)}>Đồng bộ Google Drive</button>
              <button className="chip action" onClick={startScheduleFlow}>Lịch ôn</button>
            </div>
            <details className="guide-topics">
              <summary>Chủ đề hướng dẫn ({GUIDE_PAGES.length})</summary>
              <div className="chips">
                {GUIDE_PAGES.map((page) => <button key={page.id} className="chip" onClick={() => ask(page.title)}>{page.title}</button>)}
              </div>
            </details>
            {messages.map((message) => (
              <div key={message.id} className={message.from === "user" ? "guide-bubble me" : "guide-bubble"}>
                <p>{message.text}</p>
                {message.ai?.state === "pending" && <p className="guide-note" role="status">Đang nhờ AI viết gọn từ hướng dẫn…</p>}
                {message.ai?.state === "done" && (
                  <div className="guide-ai" data-testid="guide-ai-answer">
                    <p>{message.ai.text}</p>
                    <p className="guide-note">AI tóm tắt từ: {message.ai.sources.join(", ")}. AI có thể sai, hãy đối chiếu với hướng dẫn bên dưới.</p>
                  </div>
                )}
                {message.pages?.map((page) => (
                  <article className="guide-card" key={page.id} data-testid={`guide-${page.id}`}>
                    <h4>{page.title}</h4>
                    <Body text={page.body} />
                    <div className="card-actions">
                      {page.actions.map((action) => action.href.startsWith("/setup/")
                        ? <a key={action.href + action.label} className="btn" href={action.href} download>{action.label}</a>
                        : <Link key={action.href + action.label} className="btn" href={action.href} onClick={() => setOpen(false)}>{action.label}</Link>)}
                    </div>
                  </article>
                ))}
                {message.offerSetup && setup.step === "idle" && (
                  <div className="card-actions"><button className="btn" onClick={startSetup}>Cài từng bước cùng mình</button></div>
                )}
              </div>
            ))}
            {community.step !== "idle" && (
              <div className="guide-bubble flow">
                <CommunityCard state={community} busy={busy} lessons={store.lessons} onEvent={(event) => void sendCommunity(event)} onSetup={startSetup} />
              </div>
            )}
            {setup.step !== "idle" && (
              <div className="guide-bubble flow">
                <SetupCard state={setup} busy={busy} appKey={appKey} onEvent={(event) => void sendSetup(event)} />
              </div>
            )}
            {vault.step !== "idle" && (
              <div className="guide-bubble flow">
                <VaultCard state={vault} busy={busy} onEvent={(event) => void sendVault(event)} />
              </div>
            )}
            {drive.step !== "idle" && (
              <div className="guide-bubble flow">
                <DriveCard state={drive} busy={busy} onEvent={(event) => void sendDrive(event)} />
              </div>
            )}
            {scheduleFlow.step !== "idle" && (
              <div className="guide-bubble flow">
                <ScheduleCard state={scheduleFlow} busy={busy} onEvent={(event) => void sendScheduleFlow(event)} />
              </div>
            )}
          </div>
          <form className="guide-form" onSubmit={submit}>
            <input aria-label="Câu hỏi cho trợ lý" className="input" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ví dụ: làm sao chuyển bài sang máy khác?" />
            <button className="guide-send" type="submit" aria-label="Hỏi">↑</button>
          </form>
        </section>
      )}
    </>
  );
}

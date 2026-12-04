"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { GUIDE_PAGES, GuidePage, answerGuide } from "@/lib/guide/search";
import { parseCommand } from "@/lib/guide/flow/commands";
import { wantsStepByStepSetup } from "@/lib/guide/flow/intents";
import { browserSetupServices, readAppKey } from "@/lib/guide/flow/services";
import { SETUP_STORAGE_KEY, loadSetup, saveSetup } from "@/lib/guide/flow/storage";
import { INITIAL_SETUP, type SetupEvent, type SetupState, isWorkerAddress } from "@/lib/guide/flow/types";
import { readCloudConfig } from "@/lib/speech/cloud";
import { SetupCard } from "./guide-setup-card";

type Message = { id: number; from: "user" | "guide"; text: string; pages?: GuidePage[]; offerSetup?: boolean };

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
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  // The listener below is registered once, so it reads the live state through refs.
  const setupRef = useRef(setup);
  const busyRef = useRef(false);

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

  function ask(question: string) {
    const text = question.trim();
    if (!text) return;
    setInput("");
    const step = setupRef.current.step;
    const inFlow = step !== "idle";

    const command = inFlow ? parseCommand(text) : null;
    if (command === "help") return say({ from: "user", text }, { from: "guide", text: HELP });
    if (command === "cancel") {
      say({ from: "user", text }, { from: "guide", text: "Đã dừng việc cài Cloudflare." });
      return void sendSetup({ type: "CANCEL" });
    }
    if (command === "back") {
      say({ from: "user", text });
      return void sendSetup({ type: "BACK" });
    }
    if ((step === "url" || step === "failed") && isWorkerAddress(text)) {
      say({ from: "user", text });
      return void sendSetup({ type: "SET_URL", url: text });
    }
    if (wantsStepByStepSetup(text)) {
      say({ from: "user", text });
      return startSetup();
    }

    const found = answerGuide(text);
    say({ from: "user", text }, found.length
      ? { from: "guide", text: "Mình tìm thấy hướng dẫn này:", pages: found.slice(0, 2), offerSetup: found.some((page) => page.id === "cloud-voice") }
      : { from: "guide", text: "Mình chưa có hướng dẫn cho câu này. Bạn thử chọn một chủ đề ở trên, hoặc hỏi bằng từ khác." });
  }

  /** Starts the Cloudflare flow, or shows the card again when the learner is already part-way through. */
  function startSetup() {
    setOpen(true);
    const step = setupRef.current.step;
    if (step === "idle" || step === "done" || step === "failed") void sendSetup({ type: "START" });
  }

  useEffect(() => {
    // Saved state exists only in the browser, so it is read after the first render to match the server's HTML.
    queueMicrotask(() => {
      const loaded = loadSetup(window.localStorage.getItem(SETUP_STORAGE_KEY));
      update(loaded.state);
      if (loaded.reset) say({ from: "guide", text: "App vừa cập nhật, nên phần cài Cloudflare quay về đầu. Các cài đặt đã lưu vẫn còn nguyên." });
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
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, open, setup]);

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(input);
  }

  return (
    <>
      {!open && <button className="guide-fab" aria-label="Mở trợ lý hướng dẫn" onClick={() => setOpen(true)}>?</button>}
      {open && (
        <section className="guide-panel" role="dialog" aria-label="Trợ lý hướng dẫn">
          <div className="guide-head">
            <strong>Trợ lý hướng dẫn</strong>
            <button className="icon-btn" aria-label="Đóng trợ lý" onClick={() => setOpen(false)}>⌄</button>
          </div>
          <div className="guide-list" ref={listRef}>
            <p className="guide-bubble">{GREETING}</p>
            <div className="chips">
              {needsSetup && setup.step === "idle" && <button className="chip" onClick={startSetup}>Cài Cloudflare từng bước</button>}
              {GUIDE_PAGES.map((page) => <button key={page.id} className="chip" onClick={() => ask(page.title)}>{page.title}</button>)}
            </div>
            {messages.map((message) => (
              <div key={message.id} className={message.from === "user" ? "guide-bubble me" : "guide-bubble"}>
                <p>{message.text}</p>
                {message.pages?.map((page) => (
                  <article className="guide-card" key={page.id} data-testid={`guide-${page.id}`}>
                    <h4>{page.title}</h4>
                    <Body text={page.body} />
                    <div className="card-actions">
                      {page.actions.map((action) => (
                        <Link key={action.href + action.label} className="btn" href={action.href} onClick={() => setOpen(false)}>{action.label}</Link>
                      ))}
                    </div>
                  </article>
                ))}
                {message.offerSetup && setup.step === "idle" && (
                  <div className="card-actions"><button className="btn" onClick={startSetup}>Cài từng bước cùng mình</button></div>
                )}
              </div>
            ))}
            {setup.step !== "idle" && (
              <div className="guide-bubble">
                <SetupCard state={setup} busy={busy} appKey={appKey} onEvent={(event) => void sendSetup(event)} />
              </div>
            )}
          </div>
          <form className="guide-form" onSubmit={submit}>
            <input aria-label="Câu hỏi cho trợ lý" className="input" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ví dụ: làm sao chuyển bài sang máy khác?" />
            <button className="btn primary" type="submit">Hỏi</button>
          </form>
        </section>
      )}
    </>
  );
}

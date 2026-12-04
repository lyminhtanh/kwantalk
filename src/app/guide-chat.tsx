"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { GUIDE_PAGES, GuidePage, answerGuide } from "@/lib/guide/search";

type Message = { id: number; from: "user" | "guide"; text: string; pages?: GuidePage[] };

export const GUIDE_EVENT = "kwankii:guide";
const GREETING = "Chào bạn. Hỏi mình cách dùng các tính năng của app, ví dụ cài giọng đám mây, sao lưu bài hay cài app lên điện thoại.";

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

/** Floating help chat. Answers come from the bundled guide pages; it explains and links, and never changes settings. */
export function GuideChat() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);

  function ask(question: string) {
    const text = question.trim();
    if (!text) return;
    const found = answerGuide(text);
    const answer: Message = found.length
      ? { id: nextId.current + 1, from: "guide", text: "Mình tìm thấy hướng dẫn này:", pages: found.slice(0, 2) }
      : { id: nextId.current + 1, from: "guide", text: "Mình chưa có hướng dẫn cho câu này. Bạn thử chọn một chủ đề ở trên, hoặc hỏi bằng từ khác." };
    const base = nextId.current;
    nextId.current += 2;
    setMessages((current) => [...current, { id: base, from: "user", text }, answer]);
    setInput("");
  }

  useEffect(() => {
    const onGuide = (event: Event) => {
      const query = (event as CustomEvent<{ query?: string }>).detail?.query;
      setOpen(true);
      if (query) ask(query);
    };
    window.addEventListener(GUIDE_EVENT, onGuide);
    return () => window.removeEventListener(GUIDE_EVENT, onGuide);
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, open]);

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
              </div>
            ))}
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

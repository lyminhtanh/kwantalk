"use client";

import { useEffect, useState, startTransition } from "react";
import { t, tx } from "@/lib/i18n";
import { readShareLink } from "@/lib/share-link";
import { mergeImport, type Lesson, type SentencePair } from "@/lib/lessons";
import { useLessons } from "../providers";
import { Icon } from "../icon-set";

const sharePageStyles = `
  body:has(.share-page) { overflow: hidden; }
  body:has(.share-page) main.shell { position: fixed; inset: 0; min-height: 0; padding: 0; overflow: hidden; }
  .share-page .sheet-top { gap: var(--kt-space-2, 8px); min-width: 0; }
  .share-page .sheet-top .icon-btn { flex: none; min-width: var(--kt-touch-min); min-height: var(--kt-touch-min); }
  .share-page .sheet-top h2 { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .share-page .share-body { width: 100%; min-width: 0; min-height: 0; overscroll-behavior: contain; }
  .share-page .share-pair { display: grid; grid-template-columns: auto minmax(0, 1fr) var(--kt-touch-min); width: 100%; min-width: 0; gap: var(--kt-space-2, 8px); padding: var(--kt-space-2, 8px); }
  .share-page .share-texts { width: 100%; min-width: 0; overflow-wrap: anywhere; }
  .share-page .share-play { width: var(--kt-touch-min); height: var(--kt-touch-min); min-width: var(--kt-touch-min); min-height: var(--kt-touch-min); padding: 0; }
`;

export default function SharePage() {
  const { setStore, setNotice, speakText, uiLang } = useLessons();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const decoded = readShareLink(window.location.hash);
    if (decoded) {
      startTransition(() => { setLesson(decoded); });
    } else {
      setNotice(t(uiLang, "share.cannotShare"));
    }
  }, [setNotice, uiLang]);

  async function saveToLibrary() {
    if (!lesson) return;
    setStore((current) => mergeImport(current, { version: 1, lessons: [lesson] }));
    setNotice(tx(uiLang, "import.saved", { title: lesson.title }));
    setSaved(true);
  }

  function speakPair(pair: SentencePair) {
    void speakText(pair.vietnamese, "vi-VN");
  }

  if (!lesson) {
    return (
      <section className="sheet share-page" role="dialog" aria-modal="true" aria-label={t(uiLang, "share.open")}>
        <style>{sharePageStyles}</style>
        <div className="sheet-inner">
          <h2>{t(uiLang, "share.open")}</h2>
          <p>{t(uiLang, "share.cannotShare")}</p>
          <button type="button" className="btn" onClick={() => window.history.back()}>{t(uiLang, "practice.close")}</button>
        </div>
      </section>
    );
  }

  return (
    <section className="sheet share-page" role="dialog" aria-modal="true" aria-label={lesson.title}>
      <style>{sharePageStyles}</style>
      <div className="sheet-inner">
        <div className="sheet-top">
          <button type="button" className="icon-btn" aria-label={t(uiLang, "practice.close")} onClick={() => window.history.back()}>
            <Icon name="close" />
          </button>
          <h2>{lesson.title}</h2>
        </div>
        <p className="hint">{t(uiLang, "share.readOnly")}</p>
        <div className="share-body">
          {lesson.pairs.map((pair, index) => (
            <article key={pair.id} className="share-pair" data-testid={`share-pair-${index}`}>
              <span className="share-index">{index + 1}</span>
              <div className="share-texts">
                <p className="share-en">{pair.english}</p>
                <p className="share-vi">{pair.vietnamese}</p>
              </div>
              <button type="button" className="share-play" aria-label={tx(uiLang, "card.practiceOne", { n: index + 1 })} onClick={() => speakPair(pair)}><Icon name="play" size={20} /></button>
            </article>
          ))}
        </div>
        <div className="share-actions">
          {saved ? (
            <p className="hint">{tx(uiLang, "import.saved", { title: lesson.title })}</p>
          ) : (
            <button type="button" className="btn primary" data-testid="share-save-to-library" onClick={saveToLibrary}>{t(uiLang, "share.saveToLibrary")}</button>
          )}
        </div>
      </div>
    </section>
  );
}

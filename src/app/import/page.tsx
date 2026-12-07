"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { hasAudioStorage, MAX_TOTAL_BYTES, requestPersistence, saveAudio, totalAudioBytes } from "@/lib/audio-store";
import { aiReviewAvailable, REVIEW_MESSAGES, reviewLines, Suggestion } from "@/lib/ai-review";
import { createBrowserTranslator, TranslatorInstance, translatorApiPresent, translatorAvailability, translatorSecure } from "@/lib/browser-translate";
import { cleanPaste } from "@/lib/clean";
import { findNonEnglish } from "@/lib/language";
import { DEFAULT_LANG_PAIR, langLabel, LANGS, parseLines, pairKey, sameLangPair, ttsLang, uniqueTitle, type LangCode, type LangPair, type ParseError, type SentencePair } from "@/lib/lessons";
import { chunkTexts, clipsForRefined, readRefineMode, readStripFillers, refineAvailable, refineChunk, writeRefineMode, writeStripFillers, type RefineMode, type RefineStatus } from "@/lib/refine";
import { splitLongSentence, TimedSentence } from "@/lib/sentences";
import { ENGINES, fetchCloudHealth, readCloudConfig, writeCloudHealth } from "@/lib/speech";
import { t, tx } from "@/lib/i18n";
import { readVaultPrefs, readVaultSelected, vaultPairsOf, VAULTS_EVENT } from "@/lib/vaults";
import { RecordingPanel, RecordingResult } from "./recording-panel";
import { FeedSection } from "../my-lessons/feed-section";
import { useLessons } from "../providers";

function parsePairKey(key: string): LangPair | null {
  const [practice, meaning] = key.split("|") as [LangCode, LangCode];
  if (!LANGS.some((lang) => lang.code === practice) || !LANGS.some((lang) => lang.code === meaning) || practice === meaning) return null;
  return { practice, meaning };
}

export default function ImportPage() {
  const { store, setStore, setNotice, speakText, pauseScale, uiLang } = useLessons();
  const [title, setTitle] = useState("");
  const [input, setInput] = useState("");
  const [previewPairs, setPreviewPairs] = useState<SentencePair[]>([]);
  const [errors, setErrors] = useState<ParseError[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [nonEnglish, setNonEnglish] = useState<number[]>([]);
  const [cleanNote, setCleanNote] = useState("");
  const [aiOn, setAiOn] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion>>({});
  const [reviewing, setReviewing] = useState(false);
  const [polishingId, setPolishingId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [mode, setMode] = useState<RefineMode>("no-AI");
  const [stripFillers, setStripFillers] = useState(true);
  const [gemmaOn, setGemmaOn] = useState(false);
  const [refining, setRefining] = useState(false);
  const [refineNote, setRefineNote] = useState("");
  const [rawSnapshot, setRawSnapshot] = useState<SentencePair[] | null>(null);
  const [vaultOn, setVaultOn] = useState(false);
  const [chosenKey, setChosenKey] = useState(pairKey(DEFAULT_LANG_PAIR));
  const [newVaultOpen, setNewVaultOpen] = useState(false);
  const [newPractice, setNewPractice] = useState<LangCode>("ja");
  const [newMeaning, setNewMeaning] = useState<LangCode>("vi");

  useEffect(() => {
    const config = readCloudConfig();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the cloud setting is only known on the client
    setAiOn(aiReviewAvailable(config));
    setGemmaOn(refineAvailable(config));
    // Refresh the cached feature list so the polish controls follow what this Worker actually offers.
    let alive = true;
    if (config.url && config.key) {
      void fetchCloudHealth(config).then((health) => {
        if (!alive || typeof health === "string") return;
        writeCloudHealth(config.url, health.features);
        setAiOn(health.features.includes("ai-review"));
        setGemmaOn(health.features.includes("ai-refine"));
      });
    }
    const read = () => {
      setMode(readRefineMode());
      setStripFillers(readStripFillers());
      setVaultOn(readVaultPrefs().enabled);
      const selected = readVaultSelected();
      if (selected !== "all" && parsePairKey(selected)) setChosenKey(selected);
    };
    read();
    window.addEventListener(VAULTS_EVENT, read);
    return () => {
      alive = false;
      window.removeEventListener(VAULTS_EVENT, read);
    };
  }, []);
  const [recording, setRecording] = useState<{ blob: Blob; durationMs: number; sentences: TimedSentence[] } | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const previewRun = useRef(0);

  const chosenPair = parsePairKey(chosenKey) ?? DEFAULT_LANG_PAIR;
  const literalPair = sameLangPair(chosenPair, DEFAULT_LANG_PAIR);
  const pairs = useMemo(() => {
    const list = vaultPairsOf(store.lessons);
    if (!list.some((pair) => sameLangPair(pair, chosenPair))) list.push(chosenPair);
    return list;
  }, [store.lessons, chosenPair]);
  const pairLabel = (pair: LangPair): string => tx(uiLang, "vault.pairLabel", { meaning: langLabel(pair.meaning, uiLang), practice: langLabel(pair.practice, uiLang) });

  function stopDraft() {
    previewRun.current += 1;
    ENGINES.forEach((engine) => engine.cancel());
    setPreviewPlaying(false);
  }

  async function playDraft(list: SentencePair[]) {
    const mine = ++previewRun.current;
    setPreviewPlaying(true);
    try {
      for (const pair of list) {
        if (previewRun.current !== mine) return;
        await speakText(pair.english, ttsLang(chosenPair.practice));
        if (previewRun.current !== mine) return;
        await new Promise((resolve) => setTimeout(resolve, Math.round(600 * pauseScale)));
      }
    } catch (error) {
      console.error("Could not play the draft preview", error);
    } finally {
      if (previewRun.current === mine) setPreviewPlaying(false);
    }
  }

  function acceptRecording(result: RecordingResult) {
    stopDraft();
    setRecording({ blob: result.blob, durationMs: result.durationMs, sentences: result.sentences });
    setTitle((current) => current || result.title);
    setInput(result.sentences.map((sentence) => sentence.text).join("\n"));
    setPreviewPairs([]);
    setErrors([]);
    setRawSnapshot(null);
    setRefineNote("");
    setNotice(t(uiLang, "import.recordingAccepted"));
  }

  function preparePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    // Rule-based cleanup first: it drops headings and splits "English. Vietnamese." lines, with no model involved.
    // It only understands the English–Vietnamese pair, so other vaults paste as written.
    const cleaned = literalPair ? cleanPaste(input) : { text: input, summary: { split: 0, dropped: [] as string[], vietnameseOnly: 0 } };
    if (cleaned.text !== input) setInput(cleaned.text);
    const parts = [
      cleaned.summary.split ? tx(uiLang, "import.cleanSplit", { count: cleaned.summary.split }) : "",
      cleaned.summary.dropped.length ? tx(uiLang, "import.cleanDropped", { count: cleaned.summary.dropped.length, lines: cleaned.summary.dropped.map((line) => `“${line}”`).join(", ") }) : "",
      cleaned.summary.vietnameseOnly ? tx(uiLang, "import.cleanMeaningOnly", { count: cleaned.summary.vietnameseOnly }) : "",
    ].filter(Boolean);
    setCleanNote(parts.length ? tx(uiLang, "import.cleanDone", { parts: parts.join("; ") }) : "");
    setSuggestions({});
    setReviewNote("");
    setRawSnapshot(null);
    setRefineNote("");
    const result = parseLines(cleaned.text);
    let pairs = result.pairs;
    if (recording && !result.errors.length) {
      if (pairs.length === recording.sentences.length) {
        pairs = pairs.map((pair, index) => ({
          ...pair,
          clip: { startMs: recording.sentences[index].startMs, endMs: recording.sentences[index].endMs },
          vietnamese: pair.vietnamese.trim() ? pair.vietnamese : recording.sentences[index].translation ?? pair.vietnamese,
        }));
      } else {
        setNotice(t(uiLang, "import.clipsDropped"));
      }
    }
    setPreviewPairs(pairs);
    setTitle((current) => current.trim() || pairs[0]?.english.trim().slice(0, 48) || current);
    setErrors(result.errors);
    setNonEnglish([]);
    if (!result.pairs.length && !result.errors.length) setErrors([{ line: 0, kind: "needOne" }]);
    if (!pairs.length) return pairs;
    if (literalPair) void findNonEnglish(pairs.map((pair) => pair.english)).then(setNonEnglish);
    if (mode === "no-AI" && !result.errors.length && pairs.some((pair) => !pair.vietnamese.trim())) void translateMissing(pairs, true);
    return pairs;
  }

  function submitPreview(event: FormEvent<HTMLFormElement>) {
    const pairs = preparePreview(event);
    if (pairs.length) void playDraft(pairs);
  }

  const reviewLangs = () => ({ practice: chosenPair.practice, meaning: chosenPair.meaning, reason: uiLang });

  async function askAi() {
    const config = readCloudConfig();
    if (!aiReviewAvailable(config)) return setAiOn(false);
    setReviewing(true);
    setReviewNote("");
    const sent = previewPairs;
    const outcome = await reviewLines(config, sent.map((pair, index) => ({ id: index, en: pair.english, vi: pair.vietnamese })), { langs: reviewLangs() });
    const found: Record<string, Suggestion> = {};
    for (const suggestion of outcome.suggestions) found[sent[suggestion.id].id] = suggestion;
    setSuggestions(found);
    if (outcome.status !== "ok") setReviewNote(REVIEW_MESSAGES[outcome.status]);
    else if (!outcome.suggestions.length) setReviewNote(tx(uiLang, "import.aiCheckedNone", { count: outcome.checked }));
    else setReviewNote(tx(uiLang, "import.aiCheckedSome", { count: outcome.suggestions.length, total: outcome.checked }));
    setReviewing(false);
  }

  /** Asks the Worker to polish one sentence. The suggestion lands beside the row for the learner to accept or keep. */
  async function polishPair(pair: SentencePair) {
    const config = readCloudConfig();
    if (!aiReviewAvailable(config)) return setAiOn(false);
    setPolishingId(pair.id);
    setReviewNote("");
    const outcome = await reviewLines(config, [{ id: 0, en: pair.english, vi: pair.vietnamese }], { langs: reviewLangs() });
    setPolishingId(null);
    if (outcome.status !== "ok") {
      setReviewNote(REVIEW_MESSAGES[outcome.status]);
      return;
    }
    const suggestion = outcome.suggestions.find((item) => item.id === 0);
    if (suggestion) {
      setSuggestions((current) => ({ ...current, [pair.id]: suggestion }));
    } else {
      setReviewNote(tx(uiLang, "import.aiCheckedNone", { count: 1 }));
    }
  }

  function chooseMode(next: RefineMode) {
    setMode(next);
    writeRefineMode(next);
    setRefineNote("");
  }

  function chooseStripFillers(on: boolean) {
    setStripFillers(on);
    writeStripFillers(on);
  }

  /**
   * Cloudflare Gemma mode: sends the preview lines to the learner's Worker in chunks and replaces the
   * preview with the cleaned, re-split, translated lines. The raw preview is kept for one-click restore;
   * a chunk that fails keeps its no-AI lines, and if every chunk fails the preview stays untouched.
   */
  async function refinePairs() {
    const config = readCloudConfig();
    if (!refineAvailable(config)) {
      setGemmaOn(false);
      setRefineNote(t(uiLang, "import.refineNeedsWorker"));
      return;
    }
    const source = previewPairs;
    if (!source.length) return;
    setRefining(true);
    setRefineNote("");
    setSuggestions({});
    stopDraft();
    const chunks = chunkTexts(source.map((pair) => pair.english));
    const refined: SentencePair[] = [];
    let failed = 0;
    let lastStatus: RefineStatus = "ok";
    for (const [index, chunk] of chunks.entries()) {
      setProgress(tx(uiLang, "import.refiningProgress", { n: index + 1, total: chunks.length }));
      const outcome = await refineChunk(config, chunk.texts, { stripFillers, langs: reviewLangs() });
      if (outcome.status === "ok") {
        for (const item of outcome.items) refined.push({ id: crypto.randomUUID(), english: item.en, vietnamese: item.vi, difficult: false });
      } else {
        failed += 1;
        lastStatus = outcome.status;
        for (const pair of source.slice(chunk.from, chunk.to)) {
          const pieces = splitLongSentence(pair.english);
          for (const en of pieces) {
            refined.push({ id: crypto.randomUUID(), english: en, vietnamese: pieces.length === 1 ? pair.vietnamese : "", difficult: pair.difficult });
          }
        }
      }
    }
    setProgress("");
    setRefining(false);
    if (!chunks.length || failed === chunks.length) {
      const statusKeys = {
        offline: "import.refineOffline",
        unauthorized: "import.refineUnauthorized",
        outdated: "import.refineOutdated",
        quota: "import.refineQuota",
        error: "import.refineError",
      } as const;
      const reason = lastStatus === "ok" ? t(uiLang, "import.refineError") : t(uiLang, statusKeys[lastStatus]);
      setRefineNote(`${t(uiLang, "import.refineFallback")} ${reason}`);
      return;
    }
    if (!rawSnapshot) setRawSnapshot(source.map((pair) => ({ ...pair })));
    let pairs = refined;
    if (recording) {
      const clips = clipsForRefined(recording.sentences, refined.map((pair) => pair.english));
      pairs = refined.map((pair, index) => (clips[index] ? { ...pair, clip: clips[index] } : pair));
    }
    setPreviewPairs(pairs);
    setNonEnglish([]);
    if (literalPair) void findNonEnglish(pairs.map((pair) => pair.english)).then(setNonEnglish);
    setRefineNote(failed
      ? tx(uiLang, "import.refinePartial", { done: chunks.length - failed, total: chunks.length })
      : tx(uiLang, "import.refineDone", { count: pairs.length }));
  }

  /** Back to the exact preview the learner had before the first refine, clips included. */
  function restoreRaw() {
    if (!rawSnapshot) return;
    stopDraft();
    setPreviewPairs(rawSnapshot);
    setRawSnapshot(null);
    setSuggestions({});
    setRefineNote(t(uiLang, "import.refineRestored"));
  }

  function removePair(index: number) {
    const pair = previewPairs[index];
    if (!pair) return;
    setPreviewPairs((pairs) => pairs.filter((_, position) => position !== index));
    setSuggestions((current) => {
      if (!current[pair.id]) return current;
      const next = { ...current };
      delete next[pair.id];
      return next;
    });
  }

  function applySuggestions(ids: string[]) {
    setPreviewPairs((pairs) => pairs.flatMap((pair) => {
      const suggestion = suggestions[pair.id];
      if (!suggestion || !ids.includes(pair.id)) return [pair];
      if (!suggestion.en && !suggestion.vi) return []; // not a sentence: the suggestion is to drop it
      return [{ ...pair, english: suggestion.en || pair.english, vietnamese: suggestion.vi || pair.vietnamese }];
    }));
    setSuggestions((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
  }

  function keepAsIs(id: string) {
    setSuggestions((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
  }

  function updatePair(index: number, patch: Partial<SentencePair>) {
    setPreviewPairs((pairs) => pairs.map((pair, position) => (position === index ? { ...pair, ...patch } : pair)));
  }

  /** `auto` runs right after the preview. It only translates when the language pack is already on the device, and stays quiet otherwise. */
  async function translateMissing(source: SentencePair[] = previewPairs, auto = false) {
    if (auto && (!translatorSecure() || !translatorApiPresent())) return;
    if (!translatorSecure()) {
      setNotice(t(uiLang, "import.translateNeedsSecure"));
      return;
    }
    if (!translatorApiPresent()) {
      setNotice(t(uiLang, "import.translateNoApi"));
      return;
    }
    setBusy(true);
    if (!auto) setNotice("");
    let translator: TranslatorInstance | null = null;
    try {
      const availability = await translatorAvailability(chosenPair.practice, chosenPair.meaning);
      if (auto && availability !== "available") return;
      if (availability === "unavailable" || availability === "unsupported") {
        setNotice(tx(uiLang, "import.translateUnavailable", { practice: langLabel(chosenPair.practice, uiLang), meaning: langLabel(chosenPair.meaning, uiLang) }));
        return;
      }
      translator = await createBrowserTranslator(chosenPair.practice, chosenPair.meaning, (loaded, total) => {
        if (total) setProgress(tx(uiLang, "import.downloadingPack", { pct: Math.round((loaded / total) * 100) }));
      });
      if (!translator) throw new Error("translator unavailable");
      const missing = source.map((pair, index) => ({ pair, index })).filter(({ pair }) => !pair.vietnamese.trim());
      for (let position = 0; position < missing.length; position += 1) {
        const { pair, index } = missing[position];
        setProgress(tx(uiLang, "import.translatingProgress", { n: position + 1, total: missing.length }));
        updatePair(index, { vietnamese: await translator.translate(pair.english) });
      }
      setNotice(t(uiLang, "import.translateDone"));
    } catch (error) {
      console.error("Browser translation failed", error);
      setNotice(t(uiLang, "import.translateFail"));
    } finally {
      translator?.destroy?.();
      setProgress("");
      setBusy(false);
    }
  }

  const blocker = errors.length > 0 ? t(uiLang, "import.blocker") : "";

  async function keepRecording(lessonId: string, audio: { blob: Blob; durationMs: number }) {
    try {
      if (!hasAudioStorage()) throw new Error("no storage");
      if ((await totalAudioBytes()) + audio.blob.size > MAX_TOTAL_BYTES) {
        setNotice(t(uiLang, "import.audioFull"));
        return;
      }
      await saveAudio({ lessonId, blob: audio.blob, durationMs: audio.durationMs, createdAt: new Date().toISOString() });
      void requestPersistence();
    } catch (error) {
      console.error("Could not store the recording", error);
      setNotice(t(uiLang, "import.audioFail"));
    }
  }

  function saveLesson() {
    stopDraft();
    if (blocker || !previewPairs.length) {
      setNotice(blocker || t(uiLang, "import.needOne"));
      return;
    }
    const lessonTitle = uniqueTitle(title.trim() || previewPairs[0]?.english.trim().slice(0, 48) || (uiLang === "en" ? "New lesson" : "Bài mới"), store.lessons.map((lesson) => lesson.title));
    const lessonId = crypto.randomUUID();
    setStore((current) => ({
      ...current,
      lessons: [...current.lessons, {
        id: lessonId,
        title: lessonTitle,
        createdAt: new Date().toISOString(),
        pairs: previewPairs.map((pair) => ({ ...pair, english: pair.english.trim(), vietnamese: pair.vietnamese.trim() })),
        currentIndex: 0,
        completed: false,
        ...(vaultOn ? { langPair: chosenPair } : {}),
      }],
    }));
    if (recording) void keepRecording(lessonId, recording);
    setTitle("");
    setRecording(null);
    setInput("");
    setPreviewPairs([]);
    setErrors([]);
    setRawSnapshot(null);
    setRefineNote("");
    setNotice(tx(uiLang, "import.saved", { title: lessonTitle }));
  }

  function useNewVault() {
    if (newPractice === newMeaning) return;
    setChosenKey(pairKey({ practice: newPractice, meaning: newMeaning }));
    setNewVaultOpen(false);
  }

  return (
    <>
      <h1 className="page-title">{t(uiLang, "import.title")}</h1>
      <p className="page-sub">{literalPair ? t(uiLang, "import.sub") : tx(uiLang, "import.subPair", { practice: langLabel(chosenPair.practice, uiLang) })}</p>

      {vaultOn && (
        <div>
          <span className="field-label" id="vault-label">{t(uiLang, "vault.groupLabel")}</span>
          <div className="chips" role="radiogroup" aria-labelledby="vault-label">
            {pairs.map((pair) => (
              <button key={pairKey(pair)} type="button" role="radio" aria-checked={chosenKey === pairKey(pair)} className="chip" onClick={() => setChosenKey(pairKey(pair))}>{pairLabel(pair)}</button>
            ))}
            <button type="button" className="chip" aria-expanded={newVaultOpen} onClick={() => setNewVaultOpen((value) => !value)}>{t(uiLang, "import.newVault")}</button>
          </div>
          {newVaultOpen && (
            <div>
              <label className="field-label" htmlFor="vault-practice">{t(uiLang, "import.practiceLangLabel")}</label>
              <select id="vault-practice" className="input" value={newPractice} onChange={(event) => setNewPractice(event.target.value as LangCode)}>
                {LANGS.map((lang) => <option key={lang.code} value={lang.code}>{langLabel(lang.code, uiLang)}</option>)}
              </select>
              <label className="field-label" htmlFor="vault-meaning">{t(uiLang, "import.meaningLangLabel")}</label>
              <select id="vault-meaning" className="input" value={newMeaning} onChange={(event) => setNewMeaning(event.target.value as LangCode)}>
                {LANGS.map((lang) => <option key={lang.code} value={lang.code}>{langLabel(lang.code, uiLang)}</option>)}
              </select>
              {newPractice === newMeaning && <p className="hint">{t(uiLang, "import.sameLangError")}</p>}
              <div className="card-actions">
                <button type="button" className="btn primary" disabled={newPractice === newMeaning} onClick={useNewVault}>{t(uiLang, "import.useVault")}</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div>
        <span className="field-label" id="refine-mode-label">{t(uiLang, "import.modeLabel")}</span>
        <div className="chips" role="radiogroup" aria-labelledby="refine-mode-label">
          <button type="button" role="radio" aria-checked={mode === "no-AI"} className="chip" onClick={() => chooseMode("no-AI")}>{t(uiLang, "import.modeNoAi")}</button>
          <button type="button" role="radio" aria-checked={mode === "cloudflare-gemma"} className="chip" onClick={() => chooseMode("cloudflare-gemma")}>{t(uiLang, "import.modeGemma")}</button>
        </div>
        {mode === "cloudflare-gemma" && (
          <>
            <label className="consent">
              <input type="checkbox" checked={stripFillers} onChange={(event) => chooseStripFillers(event.target.checked)} />
              {t(uiLang, "import.stripFillers")}
            </label>
            {!gemmaOn && <p className="hint">{t(uiLang, "import.modeGemmaNeedsWorker")}</p>}
          </>
        )}
      </div>

      <form onSubmit={submitPreview}>
        <label className="field-label" htmlFor="lesson-lines">{t(uiLang, "import.linesLabel")}</label>
        <textarea id="lesson-lines" className="textarea" value={input} onChange={(event) => setInput(event.target.value)} placeholder={"I would like a cup of coffee.\nCould I see the menu?"} />
        <div className="card-actions">
          <button className="btn primary" type="submit" disabled={previewPlaying}>{t(uiLang, "import.listen")}</button>
          {previewPlaying && <button type="button" className="btn" onClick={stopDraft}>{t(uiLang, "import.stopListen")}</button>}
        </div>
      </form>

      <details className="more-ways tips">
        <summary>{t(uiLang, "import.tips")}</summary>
        {uiLang === "en"
          ? <p className="hint">Each line is one English sentence. To include the meaning, write <code>English sentence | Vietnamese meaning</code> on the same line. A missing meaning is fine; the player shows “No translation yet”. A line without <code>|</code> may be auto-translated in your browser at the check step.</p>
          : <p className="hint">Mỗi dòng là một câu tiếng Anh. Muốn kèm nghĩa Việt, viết <code>câu Anh | nghĩa Việt</code> trên cùng dòng. Thiếu nghĩa Việt vẫn lưu được; màn phát sẽ hiện “Chưa có bản dịch”. Câu không có <code>|</code> có thể được app tự dịch trong trình duyệt ở bước kiểm tra.</p>}
      </details>

      <details className="more-ways">
        <summary>{t(uiLang, "import.moreWays")}</summary>
        <RecordingPanel onResult={acceptRecording} pair={chosenPair} />
        <FeedSection />
      </details>

      {(errors.length > 0 || previewPairs.length > 0) && (
        <section aria-label={t(uiLang, "import.check")}>
          <div className="section-head">
            <h2>{t(uiLang, "import.check")}</h2>
            {previewPairs.some((pair) => !pair.vietnamese.trim()) && <button className="btn" disabled={busy || refining} onClick={() => void translateMissing()}>{busy ? t(uiLang, "import.translating") : t(uiLang, "import.translateMissing")}</button>}
            {mode === "cloudflare-gemma" && previewPairs.length > 0 && <button className="btn primary" disabled={refining || busy || !gemmaOn} onClick={() => void refinePairs()}>{refining ? t(uiLang, "import.refining") : t(uiLang, "import.refineButton")}</button>}
            {rawSnapshot && <button className="btn" disabled={refining} onClick={restoreRaw}>{t(uiLang, "import.restoreRaw")}</button>}
            {mode === "cloudflare-gemma" && aiOn && previewPairs.length > 0 && <button className="btn" disabled={reviewing || busy || refining} onClick={() => void askAi()}>{reviewing ? t(uiLang, "import.aiChecking") : t(uiLang, "import.askAi")}</button>}
            {previewPairs.length > 0 && (previewPlaying
              ? <button type="button" className="btn" onClick={stopDraft}>{t(uiLang, "import.stopListen")}</button>
              : <button type="button" className="btn" onClick={() => void playDraft(previewPairs)}>{t(uiLang, "import.listenAgain")}</button>)}
          </div>
          <label className="field-label" htmlFor="lesson-title">{t(uiLang, "card.lessonName")}</label>
          <input id="lesson-title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t(uiLang, "import.titlePlaceholder")} maxLength={100} />
          {cleanNote && <p className="progress-note" role="status" data-testid="clean-note">{cleanNote}</p>}
          {reviewNote && <p className="progress-note" role="status" data-testid="review-note">{reviewNote}</p>}
          {refineNote && <p className="progress-note" role="status" data-testid="refine-note">{refineNote}</p>}
          {Object.keys(suggestions).length > 1 && (
            <button className="btn primary" onClick={() => applySuggestions(Object.keys(suggestions))}>{tx(uiLang, "import.useAllSuggestions", { count: Object.keys(suggestions).length })}</button>
          )}
          <p className="section-sub">{tx(uiLang, "import.validCount", { count: previewPairs.length })}</p>
          {progress && <p className="progress-note" role="status">{progress}</p>}
          {nonEnglish.length > 0 && (
            <p className="progress-note" role="status" data-testid="language-warning">
              {tx(uiLang, "import.nonEnglishWarning", { lines: nonEnglish.map((index) => index + 1).join(", ") })}
            </p>
          )}
          {errors.length > 0 && (
            <div className="error-box">
              {errors.map((error, index) => (
                <p key={index}>
                  {error.kind === "needOne" ? t(uiLang, "import.needOne") : tx(uiLang, error.kind === "multiPipe" ? "parse.multiPipe" : "parse.missingPractice", { line: error.line })}
                </p>
              ))}
            </div>
          )}
          {previewPairs.map((pair, index) => (
            <div className="pair-row" key={pair.id}>
              <span className="pair-index">{index + 1}</span>
              <div className="pair-fields">
                <input aria-label={literalPair ? tx(uiLang, "import.practiceLabel", { n: index + 1 }) : tx(uiLang, "import.sentenceLabel", { n: index + 1 })} value={pair.english} onChange={(event) => updatePair(index, { english: event.target.value })} />
                <input aria-label={literalPair ? tx(uiLang, "import.meaningLabel", { n: index + 1 }) : tx(uiLang, "import.meaningGenericLabel", { n: index + 1 })} value={pair.vietnamese} onChange={(event) => updatePair(index, { vietnamese: event.target.value })} placeholder={t(uiLang, "import.translationPlaceholder")} />
              </div>
              <div className="card-actions">
                {mode === "cloudflare-gemma" && aiOn && <button className="btn" disabled={polishingId === pair.id || reviewing || refining} onClick={() => void polishPair(pair)}>{polishingId === pair.id ? t(uiLang, "import.polishing") : t(uiLang, "import.polishSentence")}</button>}
                <button className="btn" aria-label={tx(uiLang, "import.deleteSentence", { n: index + 1 })} onClick={() => removePair(index)}>{t(uiLang, "import.deleteSentenceShort")}</button>
              </div>
              {suggestions[pair.id] && (
                <div className="suggestion" data-testid={`suggestion-${index + 1}`}>
                  <p><strong>{t(uiLang, "import.suggestionTitle")}</strong> {suggestions[pair.id].reason || t(uiLang, "import.suggestionFallback")}</p>
                  {suggestions[pair.id].en || suggestions[pair.id].vi
                    ? (
                      <>
                        {suggestions[pair.id].en && suggestions[pair.id].en !== pair.english && <p>{chosenPair.practice.toUpperCase()}: {suggestions[pair.id].en}</p>}
                        {suggestions[pair.id].vi && suggestions[pair.id].vi !== pair.vietnamese && <p>{chosenPair.meaning.toUpperCase()}: {suggestions[pair.id].vi}</p>}
                      </>
                    )
                    : <p>{t(uiLang, "import.notASentence")}</p>}
                  <div className="card-actions">
                    <button className="btn primary" onClick={() => applySuggestions([pair.id])}>{suggestions[pair.id].en || suggestions[pair.id].vi ? t(uiLang, "import.useSuggestion") : t(uiLang, "import.dropLine")}</button>
                    <button className="btn" onClick={() => keepAsIs(pair.id)}>{t(uiLang, "import.keepAsIs")}</button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {blocker && <p className="progress-note">{blocker}</p>}
          {previewPairs.length > 0 && <button className="btn primary" disabled={Boolean(blocker)} onClick={saveLesson}>{t(uiLang, "import.saveLesson")}</button>}
          {" "}<Link className="btn" style={{ display: "inline-grid", alignItems: "center" }} href="/my-lessons">{t(uiLang, "import.openLibrary")}</Link>
        </section>
      )}
    </>
  );
}

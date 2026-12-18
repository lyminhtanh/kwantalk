"use client";

import Link from "next/link";
import { HighlightedText, SpeakingNotes, SentenceVisual, hasHighlight, PairNote, TokenNotes } from "../sentence-rich";
import { Component, FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { hasAudioStorage, MAX_TOTAL_BYTES, requestPersistence, saveAudio, totalAudioBytes } from "@/lib/audio-store";
import { aiReviewAvailable, REVIEW_MESSAGES, reviewLines, Suggestion } from "@/lib/ai-review";
import { createBrowserTranslator, TranslatorInstance, translatorApiPresent, translatorAvailability, translatorSecure } from "@/lib/browser-translate";
import { cleanPaste, stripSubtitleCues } from "@/lib/clean";
import { findNonEnglish } from "@/lib/language";
import { DEFAULT_LANG_PAIR, detectLessonJson, langLabel, LANGS, parseLines, pairKey, sameLangPair, ttsLang, type LangCode, type LangPair, type ParseError, type SentencePair } from "@/lib/lessons";
import { createLessonFromPairs } from "@/lib/external-tools";
import { chunkTexts, clipsForPairs, clipsForRefined, pipeLeftTexts, readStripFillers, refineAvailable, refineChunk, smartSplitText, writeStripFillers, type RefineStatus } from "@/lib/refine";
import { splitLongSentence, TimedSentence } from "@/lib/sentences";
import { playBlobClipAwaitable, stopSourceAudio } from "@/lib/source-audio";
import { ENGINES, fetchCloudHealth, readCloudConfig, writeCloudHealth } from "@/lib/speech";
import { formatQuotaReset, t, tx, type UiLang } from "@/lib/i18n";
import { readVaultPrefs, readVaultSelected, vaultPairsOf, VAULTS_EVENT } from "@/lib/vaults";
import { GuidedSentenceRecorder, RecordingPanel, RecordingResult } from "./recording-panel";
import { GuidedTabAudioSession, mergePerSentenceBlobs, planMergedClips } from "@/lib/guided-tab-audio";
import { clearImportDraft, getImportDraft, type ImportDraftSourceMeta } from "@/lib/import-draft";
import { FeedSection } from "../my-lessons/feed-section";
import { useLessons } from "../providers";

const PlayGlyph = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
);
const StopGlyph = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" /></svg>
);

/** ADR 0156 strings stay route-local (like RECOGNITION_LOCAL) so they never enter the home chunk (perf gate ADR 0046). */
const IMPORT_LOCAL: Record<string, Record<UiLang, string>> = {
  confirmSaveTitle: { vi: "Xác nhận lưu bài", en: "Confirm saving this lesson" },
  confirmSaveBody: { vi: "Lưu bài “{title}” gồm {count} câu lên thiết bị này?", en: "Save “{title}” with {count} sentences on this device?" },
  confirmSaveCancel: { vi: "Hủy — quay lại sửa", en: "Cancel — go back and edit" },
  confirmSaveOk: { vi: "Xác nhận lưu", en: "Confirm save" },
  tabCrash: { vi: "Không mở được mục này trên thiết bị/trình duyệt hiện tại. Hãy thử lại, hoặc dùng trình duyệt khác.", en: "Could not open this section on this device/browser. Try again, or use another browser." },
  tabRetry: { vi: "Thử mở lại", en: "Try opening again" },
};
const lt = (lang: UiLang, key: string) => IMPORT_LOCAL[key][lang];
const ltx = (lang: UiLang, key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), IMPORT_LOCAL[key][lang]);

/** ADR 0156: a failure mounting the record/file tab must degrade to a retryable notice, never crash the page. */
class TabErrorBoundary extends Component<{ children: ReactNode; fallbackLabel: string; retryLabel: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error("Import tab failed to open", error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="error-box" role="alert">
        <p>{this.props.fallbackLabel}</p>
        <button type="button" className="btn" onClick={() => this.setState({ failed: false })}>{this.props.retryLabel}</button>
      </div>
    );
  }
}

function parsePairKey(key: string): LangPair | null {
  const [practice, meaning] = key.split("|") as [LangCode, LangCode];
  if (!LANGS.some((lang) => lang.code === practice) || !LANGS.some((lang) => lang.code === meaning) || practice === meaning) return null;
  return { practice, meaning };
}

export default function ImportPage() {
  const { store, setStore, setNotice, speakText, pauseScale, uiLang, activeId, sheetOpen } = useLessons();
  const [title, setTitle] = useState("");
  const [input, setInput] = useState("");
  const [previewPairs, setPreviewPairs] = useState<SentencePair[]>([]);
  const [draftWarnings, setDraftWarnings] = useState<string[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftSource, setDraftSource] = useState<ImportDraftSourceMeta | null>(null);
  // Sentences the learner unticked in the review list (ADR 0068): excluded at save time only,
  // so their removal never re-indexes the kept pairs' recording clips.
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [showTranslations, setShowTranslations] = useState(true);
  const [errors, setErrors] = useState<ParseError[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [nonEnglish, setNonEnglish] = useState<number[]>([]);
  const [cleanNote, setCleanNote] = useState("");
  const [aiOn, setAiOn] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion>>({});
  const [polishingId, setPolishingId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [tab, setTab] = useState<"text" | "record" | "file">("text");
  const [showWorkerNote, setShowWorkerNote] = useState(false);
  const [speakingPairId, setSpeakingPairId] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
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
  // ADR 0163 dec.5-6 (B3): load a WebMCP-staged draft into the same preview/edit
  // state as pasted import. No draft = unchanged behaviour.
  useEffect(() => {
    const draft = getImportDraft();
    if (!draft || !draft.pairs?.length) return;
    const pairs = draft.pairs.map((pair) => ({
      id: typeof pair.id === "string" && pair.id ? pair.id : `draft-${Math.random().toString(36).slice(2)}`,
      english: typeof pair.english === "string" ? pair.english : "",
      vietnamese: typeof pair.vietnamese === "string" ? pair.vietnamese : typeof (pair as unknown as { translation?: unknown }).translation === "string" ? (pair as unknown as { translation: string }).translation : "",
      difficult: Boolean(pair.difficult),
      ...(pair.clip && typeof pair.clip.startMs === "number" && typeof pair.clip.endMs === "number" ? { clip: pair.clip } : {}),
      ...Object.fromEntries(Object.entries(pair).filter(([k]) => !["id","english","vietnamese","difficult","clip","blobUrl","objectUrl","audio"].includes(k))),
    })) as SentencePair[];
    /* eslint-disable react-hooks/set-state-in-effect -- draft is external session state only known on the client */
    setPreviewPairs(pairs);
    setDraftWarnings(draft.warnings ?? []);
    setDraftId(draft.draftId);
    setDraftSource(draft.source ?? {});
    setInput(pairs.map((pair) => pair.vietnamese.trim() ? `${pair.english} | ${pair.vietnamese}` : pair.english).join("\n"));
    if (draft.source?.title) setTitle(draft.source.title);
    const lp = draft.source?.langPair as { practice?: string; meaning?: string } | undefined;
    if (lp?.practice && lp?.meaning) { const key = `${lp.practice}|${lp.meaning}`; if (parsePairKey(key)) setChosenKey(key); }
    const guide = (draft.source?.metadata as { recordingGuide?: { mode?: string } } | undefined)?.recordingGuide;
    if (guide?.mode === "tab-audio") setTab("record");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const [recording, setRecording] = useState<{ blob: Blob; durationMs: number; sentences: TimedSentence[] } | null>(null);
  // ADR 0163 B4: guided per-sentence tab takes live in-session only; merged at Save.
  const [guidedSession, setGuidedSession] = useState<GuidedTabAudioSession | null>(null);
  const [guidedVersion, setGuidedVersion] = useState(0);
  // Render-phase adjustment (React docs pattern): recreates the session when the sentence count changes.
  if ((guidedSession?.sentenceCount ?? 0) !== previewPairs.length) {
    setGuidedSession(previewPairs.length ? new GuidedTabAudioSession(previewPairs.length) : null);
  }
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
    stopSourceAudio();
    setPreviewPlaying(false);
    setSpeakingPairId(null);
  }

  // ADR 0138: previewing a just-recorded lesson plays the recorded slice per
  // sentence (from the in-session blob — no lessonId exists yet), TTS only when
  // the pair carries no clip.
  async function speakPreviewPair(pair: SentencePair): Promise<void> {
    if (recording && pair.clip) {
      try {
        if (await playBlobClipAwaitable(recording.blob, pair.clip)) return;
      } catch (error) {
        console.error("Could not play the recorded clip", error);
      }
    }
    await speakText(pair.english, ttsLang(chosenPair.practice));
  }

  async function playDraft(list: SentencePair[]) {
    const mine = ++previewRun.current;
    setSpeakingPairId(null);
    setPreviewPlaying(true);
    try {
      for (const pair of list) {
        if (previewRun.current !== mine) return;
        await speakPreviewPair(pair);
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
    setTab("text");
    setNotice(t(uiLang, "import.recordingAccepted"));
  }

  /** Builds the no-AI preview from `text` and shows it. `autoTranslate` is off on the smart-split path, which decides translation itself. */
  function buildPreview(text: string, autoTranslate: boolean): SentencePair[] {
    // JSON pasted into the text tab must never line-split into garbage sentences:
    // hand it to the assistant's JSON import flow instead.
    const jsonPayload = detectLessonJson(text);
    if (jsonPayload) {
      setNotice("Đây là JSON bài học, không phải các dòng văn bản. Mình chuyển sang luồng nhập JSON — dán lại ở đó để xem bản nháp.");
      setPreviewPairs([]); setErrors([{ line: 0, kind: "needOne" }]);
      window.dispatchEvent(new CustomEvent("kwankii:guide", { detail: { flow: "create-json", json: jsonPayload } }));
      return [];
    }
    setNotice("");
    // Rule-based cleanup first: it drops headings and splits "English. Vietnamese." lines, with no model involved.
    // It only understands the English–Vietnamese pair, so other vaults paste as written.
    const cleaned = literalPair ? cleanPaste(text) : { text: stripSubtitleCues(text), summary: { split: 0, dropped: [] as string[], vietnameseOnly: 0 } };
    if (cleaned.text !== text) setInput(cleaned.text);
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
    // ADR 0156: split pasted prose on one line by sentence punctuation, and cut
    // any remaining >22-word sentence (79 word etc.) via splitLongSentence.
    let pairs: SentencePair[] = result.pairs.flatMap((pair) => {
      const pieces = pair.english.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean)
        .flatMap((s) => splitLongSentence(s));
      if (pieces.length <= 1) return [pair];
      return pieces.map((en, i) => ({ ...pair, id: `${pair.id}-s${i}`, english: en, vietnamese: i === 0 ? pair.vietnamese : "", clip: undefined }));
    });
    if (recording && !result.errors.length) {
      // ADR 0135: match clips by sentence content in order — cleanup may split or
      // merge lines, so pair count need not equal sentence count. Unmatched pairs
      // simply carry no clip and fall back to TTS per sentence.
      const clips = clipsForPairs(recording.sentences, pairs.map((pair) => pair.english));
      pairs = pairs.map((pair, index) => ({
        ...pair,
        ...(clips[index] ? { clip: clips[index] } : {}),
        vietnamese: pair.vietnamese.trim() ? pair.vietnamese : recording.sentences[index]?.translation ?? pair.vietnamese,
      }));
      if (!clips.some(Boolean)) setNotice(t(uiLang, "import.clipsDropped"));
    }
    /* eslint-disable react-hooks/set-state-in-effect -- draft is external session state only known on the client */
    setPreviewPairs(pairs);
    setConfirmSave(false);
    setExcludedIds([]);
    setTitle((current) => current.trim() || pairs[0]?.english.trim().slice(0, 48) || current);
    setErrors(result.errors);
    setNonEnglish([]);
    if (!result.pairs.length && !result.errors.length) setErrors([{ line: 0, kind: "needOne" }]);
    if (!pairs.length) return pairs;
    if (literalPair) void findNonEnglish(pairs.map((pair) => pair.english)).then(setNonEnglish);
    if (autoTranslate && !result.errors.length && pairs.some((pair) => !pair.vietnamese.trim())) void translateMissing(pairs, true);
    return pairs;
  }

  function preparePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return buildPreview(input, true);
  }

  function submitPreview(event: FormEvent<HTMLFormElement>) {
    const pairs = preparePreview(event);
    if (pairs.length) void playDraft(pairs);
  }

  const reviewLangs = () => ({ practice: chosenPair.practice, meaning: chosenPair.meaning, reason: uiLang });

  /** Asks the Worker to polish one sentence ("Trau chuốt"). The suggestion lands beside the row for the learner to accept or keep. */
  async function polishPair(pair: SentencePair) {
    const config = readCloudConfig();
    if (!aiReviewAvailable(config)) return setAiOn(false);
    setPolishingId(pair.id);
    setReviewNote("");
    const outcome = await reviewLines(config, [{ id: 0, en: pair.english, vi: pair.vietnamese }], { langs: reviewLangs() });
    setPolishingId(null);
    if (outcome.status !== "ok") {
      setReviewNote(outcome.status === "quota" ? tx(uiLang, "import.refineQuota", { reset: formatQuotaReset(uiLang) }) : REVIEW_MESSAGES[outcome.status]);
      return;
    }
    const suggestion = outcome.suggestions.find((item) => item.id === 0);
    if (suggestion) {
      setSuggestions((current) => ({ ...current, [pair.id]: suggestion }));
    } else {
      setReviewNote(tx(uiLang, "import.aiCheckedNone", { count: 1 }));
    }
  }

  function chooseStripFillers(on: boolean) {
    setStripFillers(on);
    writeStripFillers(on);
  }

  /**
   * "Tách câu thông minh" (ADR 0024): first the local rule transform (merge broken lines, strip fillers
   * when on, clause-split), then a no-AI preview of the result. When the learner's Worker offers
   * ai-refine, the non-pipe lines of that preview also go to Gemma in chunks and the preview is replaced
   * by the refined lines; pipe lines (`EN | VI` already paired) pass through untouched. The pre-refine
   * preview is kept for one-click restore; a chunk that fails keeps its local lines, and if every chunk
   * fails the local preview stays as shown, with the reason named.
   */
  async function smartSplit() {
    if (refining || busy || !input.trim()) return;
    stopDraft();
    const transformed = smartSplitText(input, stripFillers);
    if (transformed !== input) setInput(transformed);
    const source = buildPreview(transformed, false);
    if (!source.length) return;
    const config = readCloudConfig();
    if (!refineAvailable(config)) {
      setGemmaOn(false);
      if (source.some((pair) => !pair.vietnamese.trim())) void translateMissing(source, true);
      setRefineNote(tx(uiLang, "import.smartDone", { count: source.length }));
      return;
    }
    setGemmaOn(true);
    setRefining(true);
    setRefineNote("");
    setSuggestions({});
    const pipeTexts = pipeLeftTexts(transformed);
    const refined: SentencePair[] = [];
    let failed = 0;
    let chunkTotal = 0;
    let lastStatus: RefineStatus = "ok";
    let index = 0;
    while (index < source.length) {
      if (pipeTexts.has(source[index].english.trim())) {
        refined.push(source[index]);
        index += 1;
        continue;
      }
      let end = index;
      while (end < source.length && !pipeTexts.has(source[end].english.trim())) end += 1;
      const run = source.slice(index, end);
      const chunks = chunkTexts(run.map((pair) => pair.english));
      chunkTotal += chunks.length;
      for (const [chunkIndex, chunk] of chunks.entries()) {
        setProgress(tx(uiLang, "import.refiningProgress", { n: chunkTotal - chunks.length + chunkIndex + 1, total: chunkTotal }));
        const outcome = await refineChunk(config, chunk.texts, { stripFillers, langs: reviewLangs() });
        if (outcome.status === "ok") {
          for (const item of outcome.items) refined.push({ id: crypto.randomUUID(), english: item.en, vietnamese: item.vi, difficult: false });
        } else {
          failed += 1;
          lastStatus = outcome.status;
          for (const pair of run.slice(chunk.from, chunk.to)) {
            const pieces = splitLongSentence(pair.english);
            for (const en of pieces) {
              refined.push({ id: crypto.randomUUID(), english: en, vietnamese: pieces.length === 1 ? pair.vietnamese : "", difficult: pair.difficult });
            }
          }
        }
      }
      index = end;
    }
    setProgress("");
    setRefining(false);
    if (!chunkTotal || failed === chunkTotal) {
      const statusKeys = {
        offline: "import.refineOffline",
        unauthorized: "import.refineUnauthorized",
        outdated: "import.refineOutdated",
        quota: "import.refineQuota",
        error: "import.refineError",
      } as const;
      const reason = lastStatus === "ok" ? t(uiLang, "import.refineError") : lastStatus === "quota" ? tx(uiLang, "import.refineQuota", { reset: formatQuotaReset(uiLang) }) : t(uiLang, statusKeys[lastStatus]);
      setRefineNote(`${t(uiLang, "import.refineFallback")} ${reason}`);
      return;
    }
    if (!rawSnapshot) setRawSnapshot(source.map((pair) => ({ ...pair })));
    let pairs = refined;
    if (recording) {
      const clips = clipsForRefined(recording.sentences, refined.map((pair) => pair.english));
      pairs = refined.map((pair, clipIndex) => (clips[clipIndex] ? { ...pair, clip: clips[clipIndex] } : pair));
    }
    /* eslint-disable react-hooks/set-state-in-effect -- draft is external session state only known on the client */
    setPreviewPairs(pairs);
    setNonEnglish([]);
    if (literalPair) void findNonEnglish(pairs.map((pair) => pair.english)).then(setNonEnglish);
    setRefineNote(failed
      ? tx(uiLang, "import.refinePartial", { done: chunkTotal - failed, total: chunkTotal })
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

  /** Plays one preview sentence on its own; tapping it again while it plays stops it. */
  async function playPair(pair: SentencePair) {
    if (speakingPairId === pair.id) {
      stopDraft();
      return;
    }
    const mine = ++previewRun.current;
    setPreviewPlaying(false);
    setSpeakingPairId(pair.id);
    try {
      await speakPreviewPair(pair);
    } catch (error) {
      console.error("Could not play the sentence", error);
    } finally {
      if (previewRun.current === mine) setSpeakingPairId(null);
    }
  }

  /** Joins a preview sentence with the next one, for lines the splitter cut too fine. */
  function mergePair(index: number) {
    const a = previewPairs[index];
    const b = previewPairs[index + 1];
    if (!a || !b) return;
    stopDraft();
    const merged: SentencePair = {
      ...a,
      english: `${a.english.trim()} ${b.english.trim()}`.trim(),
      vietnamese: [a.vietnamese.trim(), b.vietnamese.trim()].filter(Boolean).join(" "),
      clip: a.clip && b.clip ? { startMs: a.clip.startMs, endMs: b.clip.endMs } : a.clip,
      difficult: a.difficult || b.difficult,
    };
    setPreviewPairs((pairs) => [...pairs.slice(0, index), merged, ...pairs.slice(index + 2)]);
    setSuggestions((current) => {
      if (!current[a.id] && !current[b.id]) return current;
      const next = { ...current };
      delete next[a.id];
      delete next[b.id];
      return next;
    });
  }

  /** Wipes the whole draft: text, preview and the attached recording. Title and Ngăn bài stay as chosen. */
  function clearDraft() {
    stopDraft();
    setInput("");
    setPreviewPairs([]);
    setExcludedIds([]);
    setErrors([]);
    setRecording(null);
    setRawSnapshot(null);
    setSuggestions({});
    setReviewNote("");
    setRefineNote("");
    setCleanNote("");
    setNonEnglish([]);
    setProgress("");
    setConfirmClear(false);
    setConfirmSave(false);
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

  function requestSave() {
    stopDraft();
    const kept = previewPairs.filter((pair) => !excludedIds.includes(pair.id));
    if (blocker || !kept.length) { setNotice(blocker || t(uiLang, "import.needOne")); return; }
    if (!title.trim() && !kept[0]?.english.trim()) { setNotice(t(uiLang, "import.needOne")); return; }
    setConfirmSave(true);
  }
  async function saveLesson() {
    setConfirmSave(false);
    stopDraft();
    // ADR 0068: unticked sentences drop out here, just before saving; kept pairs keep their clip as-is.
    const keptPairs = previewPairs.filter((pair) => !excludedIds.includes(pair.id));
    if (blocker || !keptPairs.length) {
      setNotice(blocker || t(uiLang, "import.needOne"));
      return;
    }
    // ADR 0163 B4/Q9: merge guided per-sentence takes into the single lesson blob; clips become ranges in it.
    let guidedAudio: { blob: Blob; durationMs: number } | null = null;
    let guidedClips: ReturnType<typeof planMergedClips> | null = null;
    const gSession = guidedSession;
    if (gSession && gSession.size > 0 && !recording) {
      try {
        const entries = gSession.entries();
        guidedClips = planMergedClips(entries);
        const total = entries.reduce((s2, e) => s2 + e.durationMs, 0);
        guidedAudio = { blob: await mergePerSentenceBlobs(entries), durationMs: total };
      } catch (error) {
        console.error("Could not merge guided sentence recordings", error);
        setNotice(uiLang === "en" ? "Could not merge the per-sentence recordings; the lesson was not saved without its audio. Try again or record one whole-tab take." : "Không ghép được các đoạn ghi theo câu; bài chưa được lưu thiếu âm thanh. Hãy thử lại hoặc ghi một lần nguyên tab.");
        return;
      }
    }
    // ADR 0137: creation goes through the shared pure core; the import page only maps its preview pairs onto it.
    const result = createLessonFromPairs(
      {
        title: title.trim() || keptPairs[0]?.english.trim().slice(0, 48) || (uiLang === "en" ? "New lesson" : "Bài mới"),
        sentences: keptPairs.map((pair) => ({
          id: pair.id,
          text: pair.english,
          translation: pair.vietnamese,
          difficult: pair.difficult,
          ...(pair.clip ? { clip: pair.clip } : {}),
          ...((() => { const gc = guidedClips?.get(previewPairs.indexOf(pair)); return gc ? { clip: gc } : {}; })()),
          ...((pair as SentencePair).note ? { note: (pair as SentencePair).note } : {}),
          ...((pair as unknown as { imageUrl?: string }).imageUrl ? { imageUrl: (pair as unknown as { imageUrl: string }).imageUrl } : {}),
          ...((pair as unknown as { visualRef?: string }).visualRef ? { visualRef: (pair as unknown as { visualRef: string }).visualRef } : {}),
          ...((pair as unknown as { highlightWords?: string[] }).highlightWords ? { highlightWords: (pair as unknown as { highlightWords: string[] }).highlightWords } : {}),
          ...(pair.targetHighlightWords ? { targetHighlightWords: pair.targetHighlightWords } : {}),
          ...((pair as unknown as { tokens?: unknown }).tokens ? { tokens: (pair as unknown as { tokens: never }).tokens } : {}),
          ...((pair as unknown as { speakingNotes?: unknown }).speakingNotes ? { speakingNotes: (pair as unknown as { speakingNotes: never }).speakingNotes } : {}),
          ...((pair as unknown as { audio?: unknown }).audio ? { audio: (pair as unknown as { audio: never }).audio } : {}),
          ...((() => { const gc = guidedClips?.get(previewPairs.indexOf(pair)); return gc ? { audio: { ...((pair as unknown as { audio?: object }).audio ?? {}), status: "recorded" as const, trimStartMs: 0, trimEndMs: gc.endMs - gc.startMs } } : {}; })()),
        })),
        ...(draftSource?.origin ? { origin: draftSource.origin as { url?: string; type?: string } } : {}),
        ...(typeof (draftSource as { coverImageUrl?: unknown } | null)?.coverImageUrl === "string" ? { coverImageUrl: (draftSource as { coverImageUrl: string }).coverImageUrl } : {}),
        ...(draftSource?.metadata ? { metadata: draftSource.metadata as never } : {}),
        ...(Array.isArray((draftSource as { tags?: unknown } | null)?.tags) ? { tags: (draftSource as { tags: string[] }).tags } : {}),
        ...(vaultOn || draftSource?.langPair ? { langPair: (draftSource?.langPair as never) ?? chosenPair } : {}),
      },
      { getStore: () => store, setStore },
    );
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    const lessonId = result.lessonId;
    const lessonTitle = result.title;
    if (draftId) { clearImportDraft(); setDraftId(null); setDraftWarnings([]); setDraftSource(null); }
    if (recording) void keepRecording(lessonId, recording);
    else if (guidedAudio) void keepRecording(lessonId, guidedAudio);
    guidedSession?.clear();
    setTitle("");
    setRecording(null);
    setInput("");
    setPreviewPairs([]);
    setExcludedIds([]);
    setErrors([]);
    setRawSnapshot(null);
    setRefineNote("");
    setNotice(tx(uiLang, "import.saved", { title: lessonTitle }));
  }

  function togglePairKept(pairId: string, kept: boolean) {
    setExcludedIds((current) => (kept ? current.filter((id) => id !== pairId) : current.includes(pairId) ? current : [...current, pairId]));
  }

  const keptPairs = previewPairs.filter((pair) => !excludedIds.includes(pair.id));

  function useNewVault() {
    if (newPractice === newMeaning) return;
    setChosenKey(pairKey({ practice: newPractice, meaning: newMeaning }));
    setNewVaultOpen(false);
  }

  const inputLines = input.split(/\r?\n/).filter((line) => line.trim()).length;
  const inputWords = input.trim() ? input.trim().split(/\s+/).filter(Boolean).length : 0;
  const listenSeconds = Math.round(inputWords * 0.4);
  const sourceTabs = [
    { id: "text" as const, label: t(uiLang, "import.tabText") },
    { id: "record" as const, label: t(uiLang, "import.tabRecord") },
    { id: "file" as const, label: t(uiLang, "import.tabFile") },
  ];

  return (
    <div className="import-page">
      <div className="import-head">
        <h1 className="page-title">{t(uiLang, "import.title")}</h1>
      </div>
      <p className="page-sub">{literalPair ? t(uiLang, "import.sub") : tx(uiLang, "import.subPair", { practice: langLabel(chosenPair.practice, uiLang) })}</p>
      {vaultOn && advancedOpen && (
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

      {/* Source tabs are peer choices on the main path (ADR 0056); only technical tools stay behind "Tuỳ chọn nâng cao". */}
      <nav className="import-tabs" aria-label={t(uiLang, "import.sourceTabsLabel")}>
        {sourceTabs.map((sourceTab) => (
          <button key={sourceTab.id} type="button" role="tab" aria-selected={tab === sourceTab.id} className="import-tab" onClick={() => setTab(sourceTab.id)}>{sourceTab.label}</button>
        ))}
      </nav>

      {tab === "text" && (
        <>
          <form onSubmit={submitPreview}>
            <div className="import-toolbar">
              <span className="import-meta">{tx(uiLang, "import.metaLines", { count: inputLines })} · {tx(uiLang, "import.metaSeconds", { seconds: listenSeconds })}</span>
              <div className="import-toolbar-actions" />
            </div>
            <label className="field-label" htmlFor="lesson-lines">{t(uiLang, "import.linesLabel")}</label>
            <details className="import-subtitle-details">
              <summary>{t(uiLang, "import.subtitleDetails")}</summary>
              <p className="hint" data-testid="import-subtitle-hint">{t(uiLang, "import.subtitleHint")}</p>
            </details>
            <textarea id="lesson-lines" className="textarea" value={input} onChange={(event) => setInput(event.target.value)} placeholder={"I would like a cup of coffee.\nCould I see the menu?"} />
            <div className="card-actions import-listen-row">
              <button className="btn primary import-listen-btn" type="submit" disabled={previewPlaying || !input.trim()} data-testid="import-parse-btn">{t(uiLang, "import.parse")}</button>
              {previewPlaying && <button type="button" className="btn" onClick={stopDraft}>{t(uiLang, "import.stopListen")}</button>}
            </div>
            <p className="hint" data-testid="import-parse-hint">{input.trim() ? t(uiLang, "import.parseHint") : t(uiLang, "import.parseNeedText")}</p>
          </form>

          <details className="more-ways tips">
            <summary>{t(uiLang, "import.tips")}</summary>
            {uiLang === "en"
              ? <p className="hint">Each line is one English sentence. To include the meaning, write <code>English sentence | Vietnamese meaning</code> on the same line. A missing meaning is fine; the player shows “No translation yet”. A line without <code>|</code> may be auto-translated in your browser at the check step.</p>
              : <p className="hint">Mỗi dòng là một câu tiếng Anh. Muốn kèm nghĩa Việt, viết <code>câu Anh | nghĩa Việt</code> trên cùng dòng. Thiếu nghĩa Việt vẫn lưu được; màn phát sẽ hiện “Chưa có bản dịch”. Câu không có <code>|</code> có thể được app tự dịch trong trình duyệt ở bước kiểm tra.</p>}
          </details>
        </>
      )}

      {tab === "record" && <TabErrorBoundary fallbackLabel={lt(uiLang, "tabCrash")} retryLabel={lt(uiLang, "tabRetry")}><RecordingPanel only="record" preferredSource={(draftSource?.metadata as { recordingGuide?: { mode?: string } } | undefined)?.recordingGuide?.mode === "tab-audio" ? "tab" : undefined} onResult={acceptRecording} pair={chosenPair} uiLang={uiLang} /></TabErrorBoundary>}
      {tab === "record" && previewPairs.length > 0 && guidedSession && guidedSession.sentenceCount === previewPairs.length && (() => {
        const guide = (draftSource?.metadata as { recordingGuide?: { autoAdvance?: boolean; loopSentence?: boolean } } | undefined)?.recordingGuide;
        return <GuidedSentenceRecorder key={guidedVersion} sentences={previewPairs.map((p) => p.english)} session={guidedSession} autoAdvance={guide?.autoAdvance} loopSentence={guide?.loopSentence} onChange={() => setGuidedVersion((v) => v + 1)} />;
      })()}
      {tab === "file" && <TabErrorBoundary fallbackLabel={lt(uiLang, "tabCrash")} retryLabel={lt(uiLang, "tabRetry")}><RecordingPanel only="file" onResult={acceptRecording} pair={chosenPair} uiLang={uiLang} /></TabErrorBoundary>}

      {(errors.length > 0 || previewPairs.length > 0) && (
        <section aria-label={t(uiLang, "import.check")}>
          <div className="section-head">
            <h2>{t(uiLang, "import.check")}</h2>
            {advancedOpen && previewPairs.some((pair) => !pair.vietnamese.trim()) && <button className="btn" disabled={busy || refining} onClick={() => void translateMissing()}>{busy ? t(uiLang, "import.translating") : t(uiLang, "import.translateMissing")}</button>}
            {advancedOpen && rawSnapshot && <button className="btn" disabled={refining} onClick={restoreRaw}>{t(uiLang, "import.restoreRaw")}</button>}
            {previewPairs.length > 0 && <button type="button" className="btn small" aria-pressed={!showTranslations} onClick={() => setShowTranslations((value) => !value)}>{showTranslations ? t(uiLang, "import.hideTranslations") : t(uiLang, "import.showTranslations")}</button>}
            {previewPairs.length > 0 && (previewPlaying
              ? <button type="button" className="btn" onClick={stopDraft}>{t(uiLang, "import.stopListen")}</button>
              : <button type="button" className="btn" onClick={() => void playDraft(previewPairs)}>{t(uiLang, "import.listenAgain")}</button>)}
          </div>
          <label className="field-label" htmlFor="lesson-title">{t(uiLang, "card.lessonName")}</label>
          <input id="lesson-title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t(uiLang, "import.titlePlaceholder")} maxLength={100} />
          {cleanNote && <p className="progress-note" role="status" data-testid="clean-note">{cleanNote}</p>}
          {draftWarnings.length > 0 && (
            <div className="error-box" role="status" data-testid="draft-warnings">
              {draftWarnings.map((warning, index) => (<p key={index}>{warning}</p>))}
            </div>
          )}
          {reviewNote && <p className="progress-note" role="status" data-testid="review-note">{reviewNote}</p>}
          {refineNote && <p className="progress-note" role="status" data-testid="refine-note">{refineNote}</p>}
          {Object.keys(suggestions).length > 1 && (
            <button className="btn primary" onClick={() => applySuggestions(Object.keys(suggestions))}>{tx(uiLang, "import.useAllSuggestions", { count: Object.keys(suggestions).length })}</button>
          )}
          <p className="section-sub">{tx(uiLang, "import.validCount", { count: keptPairs.length })}</p>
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
            <div className={`pair-row${excludedIds.includes(pair.id) ? " pair-excluded" : ""}`} key={pair.id}>
              <span className="pair-index">{index + 1}</span>
              <label className="pair-keep">
                <input type="checkbox" checked={!excludedIds.includes(pair.id)} aria-label={tx(uiLang, "import.keepSentence", { n: index + 1 })} onChange={(event) => togglePairKept(pair.id, event.target.checked)} />
                {t(uiLang, "import.keepSentenceShort")}
              </label>
              <div className="pair-fields">
                <input aria-label={literalPair ? tx(uiLang, "import.practiceLabel", { n: index + 1 }) : tx(uiLang, "import.sentenceLabel", { n: index + 1 })} value={pair.english} onChange={(event) => updatePair(index, { english: event.target.value })} />
                {showTranslations && <input aria-label={literalPair ? tx(uiLang, "import.meaningLabel", { n: index + 1 }) : tx(uiLang, "import.meaningGenericLabel", { n: index + 1 })} value={pair.vietnamese} onChange={(event) => updatePair(index, { vietnamese: event.target.value })} placeholder={t(uiLang, "import.translationPlaceholder")} />}
                {hasHighlight(pair) && <p className="hint" data-testid={`import-highlight-${index + 1}`}><HighlightedText pair={pair} /></p>}
                {showTranslations && hasHighlight(pair, true) && <p className="hint" data-testid={`import-target-highlight-${index + 1}`}><HighlightedText pair={pair} target /></p>}
                <SpeakingNotes pair={pair} /><PairNote pair={pair} /><TokenNotes pair={pair} />
                <SentenceVisual pair={pair} />
              </div>
              <div className="card-actions">
                <button type="button" className="btn small" aria-label={tx(uiLang, "import.playSentence", { n: index + 1 })} aria-pressed={speakingPairId === pair.id} disabled={refining} onClick={() => void playPair(pair)}>{speakingPairId === pair.id ? <StopGlyph /> : <PlayGlyph />}{speakingPairId === pair.id ? t(uiLang, "import.stopListen") : t(uiLang, "import.listen")}</button>
                {advancedOpen && aiOn && <button type="button" className="btn small" disabled={polishingId === pair.id || refining} onClick={() => void polishPair(pair)}>{polishingId === pair.id ? t(uiLang, "import.polishing") : t(uiLang, "import.polishSentence")}</button>}
                {advancedOpen && index < previewPairs.length - 1 && <button type="button" className="btn small" disabled={refining} onClick={() => mergePair(index)}>{t(uiLang, "import.mergeNext")}</button>}
                <button className="btn small" aria-label={tx(uiLang, "import.deleteSentence", { n: index + 1 })} onClick={() => removePair(index)}>{t(uiLang, "import.deleteSentenceShort")}</button>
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
        </section>
      )}

      <button type="button" className="btn advanced-toggle" aria-expanded={advancedOpen} aria-controls="import-advanced" onClick={() => setAdvancedOpen((value) => !value)}>{advancedOpen ? t(uiLang, "import.advancedClose") : t(uiLang, "import.advancedOpen")}</button>
      {advancedOpen && (
        <section id="import-advanced" className="advanced-panel" aria-label={t(uiLang, "import.advancedOpen")}>
          <div className="advanced-controls">
            <button type="button" className="btn" onClick={() => window.dispatchEvent(new CustomEvent("kwankii:guide", { detail: { flow: "create-json" } }))}>Nhập bằng AI (dán JSON)</button>
            <label className="consent">
              <input type="checkbox" checked={stripFillers} onChange={(event) => chooseStripFillers(event.target.checked)} />
              {t(uiLang, "import.stripFillers")}
            </label>
            <button type="button" className="btn small" disabled={refining || busy || !input.trim()} onClick={() => void smartSplit()}>{refining ? t(uiLang, "import.refining") : t(uiLang, "import.smartSplit")}</button>
            <button type="button" className="btn small" aria-expanded={showWorkerNote} onClick={() => setShowWorkerNote((value) => !value)}>{t(uiLang, "import.workerLabel")}</button>
          </div>
          {showWorkerNote && (
            <p className="worker-note">
              {gemmaOn
                ? t(uiLang, "import.workerNoteOn")
                : <>{t(uiLang, "import.workerNoteOff")} <Link className="link-btn" href="/settings">{t(uiLang, "import.workerNoteLink")}</Link></>}
            </p>
          )}
          <FeedSection />
          <div className="danger-zone">
            <p className="hint">{t(uiLang, "import.clearHint")}</p>
            {confirmClear ? (
              <div className="card-actions">
                <span>{t(uiLang, "import.clearConfirm")}</span>
                <button type="button" className="btn danger" disabled={!input && !previewPairs.length} onClick={clearDraft}>{t(uiLang, "import.clearAll")}</button>
                <button type="button" className="btn" onClick={() => setConfirmClear(false)}>{t(uiLang, "import.clearCancel")}</button>
              </div>
            ) : (
              <button type="button" className="btn danger" disabled={!input && !previewPairs.length} onClick={() => setConfirmClear(true)}>{t(uiLang, "import.clearAll")}</button>
            )}
          </div>
        </section>
      )}

      {confirmSave && previewPairs.length > 0 && (
        <section className="card" aria-label={lt(uiLang, "confirmSaveTitle")} data-testid="import-save-confirm">
          <h2>{lt(uiLang, "confirmSaveTitle")}</h2>
          <p>{ltx(uiLang, "confirmSaveBody", { title: title.trim() || keptPairs[0]?.english.trim().slice(0, 48) || "", count: keptPairs.length })}</p>
          <div className="card-actions">
            <button type="button" className="btn primary" onClick={saveLesson}>{lt(uiLang, "confirmSaveOk")}</button>
            <button type="button" className="btn" onClick={() => setConfirmSave(false)}>{lt(uiLang, "confirmSaveCancel")}</button>
          </div>
        </section>
      )}
      {previewPairs.length > 0 && (
        <div className={`save-bar${activeId && !sheetOpen ? " above-mini" : ""}`}>
          <span className="save-bar-text">{pairLabel(chosenPair)} · {tx(uiLang, "card.sentences", { count: keptPairs.length })}</span>
          <span className="save-bar-actions">
            <Link className="btn save-bar-link" href="/my-lessons">{t(uiLang, "import.openLibrary")}</Link>
            <button type="button" className="btn primary" disabled={Boolean(blocker) || refining || !keptPairs.length} onClick={requestSave}>{tx(uiLang, "import.saveLessonCount", { count: keptPairs.length })}</button>
          </span>
        </div>
      )}
    </div>
  );
}

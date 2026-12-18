import { cleanLessonRepetitions, createLessonFromPairs, enrichLessonTranslations, resegmentLessonSentences, restoreLessonBackup, type ExternalToolsPorts, type ExternalSentence } from "../../external-tools.ts";
import { stripFillersAndStutters } from "../../refine-core.ts";
import { INITIAL_TOOL, TOOL_STEPS } from "./tool-storage.ts";

export { INITIAL_TOOL, TOOL_STEPS };
import { detectLessonJson, parseLines } from "../../lessons.ts";

export type ToolStep = (typeof TOOL_STEPS)[number];
export type ToolMode = "create" | "resegment" | "enrich" | "clean";

export type EnrichDraftRow = {
  sentenceNumber: number;
  english: string;
  oldVi: string;
  draft: string;
  reason: string;
  source: string;
  selected: boolean;
  longSource: boolean;
};
export type EnrichSnapshotEntry = { sentenceNumber: number; oldVi: string };

export type CleanDraftRow = {
  sentenceNumber: number;
  original: string;
  draft: string;
  /** light = local stripper; worker = /ai/refine per sentence; manual = user will edit the light draft. */
  source: string;
  reason: string;
  selected: boolean;
};
export type CleanLevel = "light" | "standard";

/** Same length gate as the clean core (external-tools.ts): growth <=1.5x+20, keep >=50% of stripped length. */
export function passesCleanGate(original: string, cleaned: string): boolean {
  const orig = original.trim(); const c = cleaned.trim();
  if (!c) return false;
  if (c.length > orig.length * 1.5 + 20) return false;
  const strippedLen = stripFillersAndStutters(orig).length;
  return !(strippedLen > 0 && c.length < strippedLen * 0.5);
}

export type ToolState = {
  v: 1;
  step: ToolStep;
  mode: ToolMode | null;
  title: string;
  draftText: string;
  lessonId: string;
  lessonTitle: string;
  oldCount: number;
  sentences: ExternalSentence[];
  resultLessonId: string;
  resultTitle: string;
  resultCount: number;
  restored: boolean;
  error: string;
  enrichRows: EnrichDraftRow[];
  enrichSnapshot: EnrichSnapshotEntry[];
  unrestorableCount: number;
  cleanRows: CleanDraftRow[];
  cleanLevel: CleanLevel;
  createInput: "text" | "json";
  createLangPair?: { practice: string; meaning: string };
  createOrigin?: { url?: string; type?: string; name?: string };
  createMetadata?: { url?: string; topic?: string; durationMs?: number; transcriptCoverageEndMs?: number; topicTags?: string[]; channelOrAuthor?: string; channelName?: string; publishDate?: string; publishedAt?: string; timingMode?: string; thumbnailUrl?: string; level?: string };
  warnings?: string[];
};

export type ToolEvent =
  | { type: "START_CREATE"; source?: "json" | "video" | "language-reactor" }
  | { type: "START_RESEGMENT" }
  | { type: "START_ENRICH" }
  | { type: "START_CLEAN" }
  /** Chat shortcut (ADR 0161): start a mode, select a lesson the chat already resolved, and advance to its draft (enrich/clean) or confirm (resegment) step in one lazy-chunk run. */
  | { type: "CHAT_START"; mode: Exclude<ToolMode, "create">; lessonId: string }
  | { type: "SUBMIT_CREATE"; title: string; text: string }
  | { type: "SUBMIT_CREATE_JSON"; json: string }
  | { type: "SELECT_LESSON"; lessonId: string }
  | { type: "SUBMIT_ENRICH_SELECTION"; sentenceNumbers: number[] }
  | { type: "SUBMIT_ENRICH_DRAFTS"; rows: { sentenceNumber: number; draft: string; selected: boolean }[] }
  | { type: "SUBMIT_CLEAN_SELECTION"; sentenceNumbers: number[]; level: CleanLevel }
  | { type: "SUBMIT_CLEAN_DRAFTS"; rows: { sentenceNumber: number; draft: string; selected: boolean }[] }
  | { type: "BACK_TO_DRAFT" }
  | { type: "SUBMIT_RESEGMENT"; text: string }
  | { type: "CONFIRM" }
  | { type: "RETRY" }
  | { type: "BACK_TO_COLLECT" }
  | { type: "REQUEST_RESTORE" }
  | { type: "RESTORE_CONFIRM" }
  | { type: "RESTORE_CANCEL" }
  | { type: "CANCEL" };

export type ToolServices = {
  ports: ExternalToolsPorts;
  listLessons: () => { id: string; title: string; pairs: { english: string; vietnamese: string }[]; langPair?: { practice: string; meaning: string } }[];
  /** Worker tier (PO-H1/3): returns suggested vi per sentenceNumber; null/empty = unavailable. */
  draftViaWorker?: (lines: { id: number; en: string; vi: string }[]) => Promise<{ id: number; vi: string; reason?: string }[] | null>;
  /** Browser on-device tier: returns translation per input text, same order; null = unavailable. */
  draftViaBrowser?: (texts: string[]) => Promise<(string | null)[] | null>;
  /** Clean "standard" tier (ADR 0151): /ai/refine per sentence, one text in -> one cleaned text or null. */
  cleanViaWorker?: (text: string) => Promise<string | null>;
};


const MAX_SENTENCES = 2000;
const MAX_CHARS = 10000;

function validateText(text: string): { sentences: ExternalSentence[]; error: string } {
  const { pairs, errors } = parseLines(text);
  if (errors.length) {
    const first = errors[0];
    const kind = first.kind === "multiPipe" ? "có nhiều hơn một dấu |" : first.kind === "missingPractice" ? "thiếu câu gốc trước dấu |" : "dòng không hợp lệ";
    return { sentences: [], error: `Dòng ${first.line} ${kind}. Mỗi dòng ghi: Câu gốc | Bản dịch.` };
  }
  if (!pairs.length) return { sentences: [], error: "Chưa có câu nào. Hãy dán ít nhất một câu." };
  if (pairs.length > MAX_SENTENCES) return { sentences: [], error: `Tối đa ${MAX_SENTENCES} câu, hiện có ${pairs.length} câu.` };
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].english.length > MAX_CHARS) return { sentences: [], error: `Câu ${i + 1} quá dài (tối đa ${MAX_CHARS} ký tự).` };
    if (pairs[i].vietnamese.length > MAX_CHARS) return { sentences: [], error: `Bản dịch câu ${i + 1} quá dài (tối đa ${MAX_CHARS} ký tự).` };
  }
  return { sentences: pairs.map((p) => ({ text: p.english, translation: p.vietnamese })), error: "" };
}


const JSON_LANGS = new Set(["vi", "en", "ja", "zh", "ko"]);
export type JsonValidation = { sentences: ExternalSentence[]; title: string; langPair?: { practice: string; meaning: string }; origin?: { url?: string; type?: string; name?: string }; metadata?: ToolState["createMetadata"]; warnings: string[]; error: string };
const TOP_KEYS = ["title","sentences","langPair","origin","sourceType","sourceName","sourceUrl","language","targetLanguage","metadata","durationMs","level","topicTags","tags","coverImageUrl"];
const SENT_KEYS = ["text","translation","clip","clipStartMs","clipEndMs","startMs","endMs","index","id","visualRef","highlightWords","targetHighlightWords","speakingNotes","difficult","note","imageUrl","english","vietnamese"];
export function validateCreateJson(rawInput: string): JsonValidation {
  const raw = detectLessonJson(rawInput) ?? rawInput.trim();
  const empty: JsonValidation = { sentences: [], title: "", warnings: [], error: "" };
  const warnings: string[] = [];
  let v: unknown;
  try { v = JSON.parse(raw); } catch (e) {
    const pos = e instanceof Error ? /position (\d+)/i.exec(e.message)?.[1] : undefined;
    return { ...empty, error: `JSON chưa đúng định dạng${pos ? ` ở đoạn thứ ${pos}` : ""}. Hãy chép lại đúng phần từ dấu { đến dấu } cuối cùng rồi thử lại.` };
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ...empty, error: "JSON phải là một đối tượng bắt đầu bằng { và kết thúc bằng }." };
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!TOP_KEYS.includes(k)) return { ...empty, error: `Trường "${k}" không được hỗ trợ. Chỉ giữ title, sentences, langPair/origin hoặc sourceType/sourceName/sourceUrl/language/targetLanguage/metadata.` };
  if (o.title !== undefined && typeof o.title !== "string") return { ...empty, error: "Tên bài (title) phải là chữ." };
  if (!Array.isArray(o.sentences) || o.sentences.length === 0) return { ...empty, error: "Chưa có câu nào trong JSON. Hãy bảo AI tạo lại với danh sách sentences có ít nhất một câu." };
  if (o.sentences.length > MAX_SENTENCES) return { ...empty, error: `Tối đa ${MAX_SENTENCES} câu, hiện có ${o.sentences.length} câu.` };
  let langPair: { practice: string; meaning: string } | undefined;
  if (o.langPair !== undefined) {
    const lp = o.langPair as Record<string, unknown> | null;
    if (!lp || typeof lp !== "object" || typeof lp.practice !== "string" || typeof lp.meaning !== "string" || !JSON_LANGS.has(lp.practice) || !JSON_LANGS.has(lp.meaning) || lp.practice === lp.meaning)
      return { ...empty, error: "Cặp ngôn ngữ chưa rõ. Xoá langPair khỏi JSON là được — app sẽ tự lấy ngôn ngữ mặc định." };
    langPair = { practice: lp.practice, meaning: lp.meaning };
  } else if (o.language !== undefined || o.targetLanguage !== undefined) {
    if (typeof o.language === "string" && typeof o.targetLanguage === "string" && JSON_LANGS.has(o.language) && JSON_LANGS.has(o.targetLanguage) && o.language !== o.targetLanguage)
      langPair = { practice: o.language, meaning: o.targetLanguage };
    else warnings.push("Bỏ qua language/targetLanguage không hợp lệ; dùng ngôn ngữ mặc định.");
  }
  // metadata (e.g. Facebook Reel: url/durationMs/transcriptCoverageEndMs/topic)
  let metadata: ToolState["createMetadata"];
  let metaUrl: string | undefined;
  if (o.metadata !== undefined) {
    const md = o.metadata as Record<string, unknown> | null;
    if (!md || typeof md !== "object" || Array.isArray(md)) return { ...empty, error: "Phần metadata trong JSON chưa đúng. Xoá metadata khỏi JSON là được." };
    metadata = {};
    const str = (k: string) => { const val = md[k]; if (val === undefined) return undefined; if (typeof val === "string") return val; warnings.push(`Bỏ qua metadata.${k} không phải chữ.`); return undefined; };
    const num = (k: string) => { const val = md[k]; if (val === undefined) return undefined; if (typeof val === "number" && Number.isFinite(val) && val >= 0) return val; warnings.push(`Bỏ qua metadata.${k} không hợp lệ.`); return undefined; };
    metaUrl = str("url"); if (metaUrl) metadata.url = metaUrl;
    const topic = str("topic"); if (topic?.trim()) metadata.topic = topic.trim();
    const dm = num("durationMs"); if (dm !== undefined) metadata.durationMs = dm;
    const cov = num("transcriptCoverageEndMs"); if (cov !== undefined) metadata.transcriptCoverageEndMs = cov;
    if (Array.isArray(md.topicTags)) { metadata.topicTags = md.topicTags.filter((x): x is string => typeof x === "string"); if (metadata.topicTags.length !== md.topicTags.length) warnings.push("Bỏ các topicTags không phải chữ."); }
    else if (md.topicTags !== undefined) warnings.push("Bỏ qua metadata.topicTags không hợp lệ.");
    for (const k of ["channelOrAuthor","channelName","publishDate","publishedAt","timingMode","thumbnailUrl","level"] as const) { const val = str(k); if (val !== undefined) (metadata as Record<string, unknown>)[k] = val; }
  }
  if (typeof o.durationMs === "number" && Number.isFinite(o.durationMs) && o.durationMs >= 0) metadata = { ...(metadata ?? {}), durationMs: o.durationMs };
  else if (o.durationMs !== undefined) warnings.push("Bỏ qua durationMs không hợp lệ.");
  if (typeof o.level === "string") metadata = { ...(metadata ?? {}), level: o.level };
  if (Array.isArray(o.topicTags)) metadata = { ...(metadata ?? {}), topicTags: o.topicTags.filter((x): x is string => typeof x === "string") };
  // origin: explicit origin wins; else sourceUrl/sourceType/sourceName/metadata.url (TED #242 / FB-Reel shape)
  let origin: { url?: string; type?: string; name?: string } | undefined;
  if (o.origin !== undefined) {
    const og = o.origin as Record<string, unknown> | null;
    if (!og || typeof og !== "object" || (og.url !== undefined && typeof og.url !== "string") || (og.type !== undefined && typeof og.type !== "string") || (og.name !== undefined && typeof og.name !== "string"))
      return { ...empty, error: "Phần origin trong JSON chưa đúng. Xoá origin khỏi JSON là được." };
    origin = { ...(og.url !== undefined ? { url: og.url as string } : {}), ...(og.type !== undefined ? { type: og.type as string } : {}), ...(og.name !== undefined ? { name: og.name as string } : {}) };
  } else {
    const url = (typeof o.sourceUrl === "string" && o.sourceUrl) || metaUrl;
    const type = typeof o.sourceType === "string" && o.sourceType ? o.sourceType : undefined;
    const name = typeof o.sourceName === "string" && o.sourceName.trim() ? o.sourceName.trim() : undefined;
    if (url || type || name) origin = { ...(url ? { url } : {}), ...(type ? { type } : {}), ...(name ? { name } : {}) };
  }
  const sentences: ExternalSentence[] = [];
  const seenIndex = new Set<string>();
  let dupIndex = false;
  for (let i = 0; i < o.sentences.length; i++) {
    const n = i + 1;
    const c = o.sentences[i] as Record<string, unknown> | null;
    if (!c || typeof c !== "object" || Array.isArray(c)) return { ...empty, error: `Câu ${n} chưa đúng định dạng. Mỗi câu phải là một đối tượng có text.` };
    for (const k of Object.keys(c)) if (!SENT_KEYS.includes(k)) return { ...empty, error: `Câu ${n}: trường "${k}" không được hỗ trợ.` };
    const textVal = (typeof c.text === "string" ? c.text : typeof c.english === "string" ? c.english : undefined);
    if (textVal === undefined || !textVal.trim()) return { ...empty, error: `Câu ${n} thiếu phần text. Sửa JSON câu ${n} rồi dán lại.` };
    if (textVal.length > MAX_CHARS) return { ...empty, error: `Câu ${n} quá dài (tối đa ${MAX_CHARS} ký tự).` };
    const trVal = typeof c.translation === "string" ? c.translation : typeof c.vietnamese === "string" ? c.vietnamese : undefined;
    if (c.translation !== undefined && c.vietnamese === undefined && typeof c.translation !== "string") return { ...empty, error: `Câu ${n}: phần dịch (translation) phải là chữ, không để số/null.` };
    if (trVal !== undefined && trVal.length > MAX_CHARS) return { ...empty, error: `Bản dịch câu ${n} quá dài (tối đa ${MAX_CHARS} ký tự).` };
    // clip: clip{} or clipStartMs/clipEndMs/startMs/endMs aliases; invalid clip warns+drops clip only, sentence kept
    let clip: { startMs: number; endMs: number } | undefined;
    let clipRaw: { startMs?: unknown; endMs?: unknown } | undefined;
    if (c.clip !== undefined) clipRaw = c.clip as Record<string, unknown>;
    else if (c.clipStartMs !== undefined || c.clipEndMs !== undefined || c.startMs !== undefined || c.endMs !== undefined)
      clipRaw = { startMs: c.clipStartMs ?? c.startMs, endMs: c.clipEndMs ?? c.endMs };
    if (clipRaw !== undefined) {
      const st = clipRaw.startMs, en = clipRaw.endMs;
      if (typeof st === "number" && typeof en === "number" && Number.isFinite(st) && Number.isFinite(en) && st >= 0 && en >= st) clip = { startMs: st, endMs: en };
      else warnings.push(`Câu ${n}: bỏ mốc thời gian không hợp lệ (đầu phải ≤ cuối), giữ lại câu.`);
    }
    let index: string | number | undefined;
    if (c.index !== undefined) {
      if ((typeof c.index === "number" && Number.isFinite(c.index)) || (typeof c.index === "string" && c.index !== "")) {
        index = c.index;
        if (seenIndex.has(String(index))) dupIndex = true; else seenIndex.add(String(index));
      } else warnings.push(`Câu ${n}: bỏ qua index không hợp lệ.`);
    }
    let visualRef: string | undefined;
    if (c.visualRef !== undefined) { if (typeof c.visualRef === "string" && c.visualRef.trim()) visualRef = c.visualRef.trim(); else warnings.push(`Câu ${n}: bỏ qua visualRef không hợp lệ.`); }
    let highlightWords: string[] | undefined;
    if (c.highlightWords !== undefined) {
      if (Array.isArray(c.highlightWords)) { highlightWords = c.highlightWords.filter((x): x is string => typeof x === "string"); if (highlightWords.length !== c.highlightWords.length) warnings.push(`Câu ${n}: bỏ các highlightWords không phải chữ.`); if (!highlightWords.length) highlightWords = undefined; }
      else warnings.push(`Câu ${n}: bỏ qua highlightWords không hợp lệ.`);
    }
    let targetHighlightWords: string[] | undefined;
    if (c.targetHighlightWords !== undefined) {
      if (Array.isArray(c.targetHighlightWords)) { targetHighlightWords = c.targetHighlightWords.filter((x): x is string => typeof x === "string"); if (targetHighlightWords.length !== c.targetHighlightWords.length) warnings.push(`Câu ${n}: bỏ các targetHighlightWords không phải chữ.`); if (!targetHighlightWords.length) targetHighlightWords = undefined; }
      else warnings.push(`Câu ${n}: bỏ qua targetHighlightWords không hợp lệ.`);
    }
    let speakingNotes: string | undefined;
    if (typeof c.speakingNotes === "string" && c.speakingNotes.trim()) speakingNotes = c.speakingNotes;
    sentences.push({
      text: textVal.trim(),
      ...(trVal?.trim() ? { translation: trVal.trim() } : {}),
      ...(clip ? { clip } : {}),
      ...(index !== undefined ? { index } : {}),
      ...(c.id !== undefined && (typeof c.id === "string" || typeof c.id === "number") ? { id: c.id } : {}),
      ...(visualRef ? { visualRef } : {}),
      ...(highlightWords ? { highlightWords } : {}),
      ...(targetHighlightWords ? { targetHighlightWords } : {}),
      ...(speakingNotes ? { speakingNotes } : (c.speakingNotes && typeof c.speakingNotes === "object" ? { speakingNotes: c.speakingNotes as ExternalSentence["speakingNotes"] } : {})),
      ...(typeof c.difficult === "boolean" ? { difficult: c.difficult } : {}),
      ...(typeof c.note === "string" ? { note: c.note } : {}),
      ...(typeof c.imageUrl === "string" ? { imageUrl: c.imageUrl } : {}),
    });
  }
  if (dupIndex) warnings.push("index bị trùng: index trùng sẽ được thay bằng mã tự sinh khi ghi bài.");
  const cov = metadata?.transcriptCoverageEndMs;
  if (cov !== undefined) { const beyond = sentences.filter((x) => x.clip && x.clip.endMs > cov).length; if (beyond) warnings.push(`${beyond} câu có mốc thời gian vượt transcriptCoverageEndMs (${cov}ms) — transcript có thể không phủ tới đó; hãy kiểm tra trước khi tin mốc này.`); }
  return { sentences, title: typeof o.title === "string" ? o.title.trim() : "", langPair, origin, metadata, warnings, error: "" };
}

function execute(state: ToolState, services: ToolServices): ToolState {
  const working: ToolState = { ...state, step: "working", error: "" };
  try {
    if (state.mode === "create") {
      const r = createLessonFromPairs({ ...(state.title.trim() ? { title: state.title.trim() } : {}), sentences: state.sentences, ...(state.createLangPair ? { langPair: state.createLangPair as never } : {}), ...(state.createOrigin ? { origin: state.createOrigin } : {}), ...(state.createMetadata ? { metadata: state.createMetadata as never } : {}) }, services.ports);
      if (!r.ok) return { ...working, step: "failed", error: r.error };
      return { ...working, step: "done", resultLessonId: r.lessonId, resultTitle: r.title, resultCount: r.sentenceCount };
    }
    if (state.mode === "enrich") {
      const updates = state.enrichRows.filter((r) => r.selected).map((r) => ({ sentenceNumber: r.sentenceNumber, translation: r.draft }));
      const snapshot: EnrichSnapshotEntry[] = state.enrichRows.filter((r) => r.selected).map((r) => ({ sentenceNumber: r.sentenceNumber, oldVi: r.oldVi }));
      const r = enrichLessonTranslations(services.ports, { lessonId: state.lessonId, updates });
      if (!r.ok) return { ...working, step: "failed", error: r.error };
      return { ...working, step: "done", resultLessonId: r.lessonId, resultCount: updates.length, restored: false, enrichSnapshot: snapshot, unrestorableCount: snapshot.filter((s) => !s.oldVi.trim()).length };
    }
    if (state.mode === "clean") {
      const changed = state.cleanRows.filter((r) => r.selected && r.draft.trim() && r.draft.trim() !== r.original.trim());
      const cleanedSentences = changed.map((r) => ({
        sentenceNumber: r.sentenceNumber, cleanedText: r.draft,
        ...(stripFillersAndStutters(r.original) !== r.original.trim() ? { removedPatterns: ["filler/stutter"] } : {}),
      }));
      const r = cleanLessonRepetitions(services.ports, { lessonId: state.lessonId, aggressiveness: state.cleanLevel, keepRawTextInNote: true, cleanedSentences });
      if (!r.ok) return { ...working, step: "failed", error: r.error };
      return { ...working, step: "done", resultLessonId: r.lessonId, resultCount: changed.length, restored: false };
    }
    const r = resegmentLessonSentences(services.ports, { lessonId: state.lessonId, sentences: state.sentences.map((s) => ({ text: s.text, translation: s.translation })), preserveOriginalBackup: true });
    if (!r.ok) return { ...working, step: "failed", error: r.error };
    return { ...working, step: "done", resultLessonId: r.lessonId, resultCount: r.sentenceCount, restored: false };
  } catch (e) {
    return { ...working, step: "failed", error: e instanceof Error ? e.message : "Không ghi được bài." };
  }
}

async function buildEnrichDrafts(state: ToolState, services: ToolServices, numbers: number[]): Promise<ToolState> {
  const lesson = services.listLessons().find((l) => l.id === state.lessonId);
  if (!lesson) return { ...state, error: "Không tìm thấy bài đó trong thư viện." };
  if (!numbers.length) return { ...state, error: "Hãy chọn ít nhất một câu cần dịch lại." };
  if (numbers.length > MAX_SENTENCES) return { ...state, error: `Tối đa ${MAX_SENTENCES} câu.` };
  const wanted = new Set(numbers);
  const picked = lesson.pairs.map((p, i) => ({ n: i + 1, en: p.english, vi: p.vietnamese })).filter((p) => wanted.has(p.n));
  for (const p of picked) if (p.en.length > MAX_CHARS) return { ...state, error: `Câu ${p.n} quá dài (tối đa ${MAX_CHARS} ký tự).` };
  const byWorker = new Map<number, { vi: string; reason: string }>();
  let workerError = "";
  let workerRan = false;
  if (services.draftViaWorker) {
    try {
      const out = await services.draftViaWorker(picked.map((p) => ({ id: p.n, en: p.en, vi: "" })));
      workerRan = true;
      for (const s of out ?? []) if (wanted.has(s.id) && s.vi?.trim()) byWorker.set(s.id, { vi: s.vi, reason: s.reason ?? "" });
    } catch (e) { workerError = e instanceof Error ? e.message : "AI chưa gọi được."; }
  }
  const needBrowser = picked.filter((p) => !byWorker.has(p.n));
  const byBrowser = new Map<number, string>();
  if (needBrowser.length && services.draftViaBrowser) {
    try {
      const out = await services.draftViaBrowser(needBrowser.map((p) => p.en));
      needBrowser.forEach((p, i) => { const t = out?.[i]; if (t?.trim()) byBrowser.set(p.n, t); });
    } catch { /* manual */ }
  }
  const rows: EnrichDraftRow[] = picked.map((p) => {
    const w = byWorker.get(p.n);
    const b = byBrowser.get(p.n);
    const source = w ? "worker" : b ? "browser" : "manual";
    // Never pass the old translation off as an AI draft: when no tier produced a new
    // translation, label it explicitly, keep the old text only as a labelled prefill,
    // and leave it unselected so Confirm cannot write it back as if it were new.
    const manualReason = workerError
      ? `AI chưa gọi được: ${workerError}`
      : workerRan
        ? "AI đã chạy nhưng không trả bản dịch mới cho câu này (Worker có thể thiếu tính năng ai-review hoặc câu được đánh giá đã đúng)."
        : "Chưa gọi được AI (chưa kết nối Worker có tính năng ai-review, hoặc đang ngoại tuyến).";
    const reason = w?.reason ?? (source === "manual" ? (p.vi.trim() ? `${manualReason} Bản nháp bên dưới là bản cũ, chưa dịch lại.` : `${manualReason} Hãy nhập bản dịch tay.`) : "");
    return {
      sentenceNumber: p.n, english: p.en, oldVi: p.vi,
      draft: w?.vi ?? b ?? p.vi, reason, source,
      selected: source === "manual" ? !p.vi.trim() : true, longSource: p.en.length > 500 || p.vi.length > 500,
    };
  });
  return { ...state, step: "draft", enrichRows: rows, error: "" };
}

async function buildCleanDrafts(state: ToolState, services: ToolServices, numbers: number[], level: CleanLevel): Promise<ToolState> {
  const lesson = services.listLessons().find((l) => l.id === state.lessonId);
  if (!lesson) return { ...state, error: "Không tìm thấy bài đó trong thư viện." };
  if (!numbers.length) return { ...state, error: "Hãy chọn ít nhất một câu cần dọn." };
  if (numbers.length > MAX_SENTENCES) return { ...state, error: `Tối đa ${MAX_SENTENCES} câu.` };
  const wanted = new Set(numbers);
  const picked = lesson.pairs.map((p, i) => ({ n: i + 1, en: p.english })).filter((p) => wanted.has(p.n));
  for (const p of picked) if (p.en.length > MAX_CHARS) return { ...state, error: `Câu ${p.n} quá dài (tối đa ${MAX_CHARS} ký tự).` };
  const rows: CleanDraftRow[] = [];
  for (const p of picked) {
    const original = p.en.trim();
    const light = stripFillersAndStutters(original);
    let draft = light, source = "light", reason = "";
    if (level === "standard" && !services.cleanViaWorker) reason = "Không sinh được bản nháp AI, đã giữ bản dọn nhẹ tại máy.";
    if (level === "standard" && services.cleanViaWorker) {
      let candidate: string | null = null;
      try { candidate = await services.cleanViaWorker(original); } catch { candidate = null; }
      if (candidate && passesCleanGate(original, candidate)) { draft = candidate.trim(); source = "worker"; }
      else if (candidate) reason = "Bản nháp AI không đạt rào kiểm tra độ dài, đã giữ bản dọn nhẹ tại máy.";
      else reason = "Không sinh được bản nháp AI, đã giữ bản dọn nhẹ tại máy.";
    }
    rows.push({ sentenceNumber: p.n, original, draft, source, reason, selected: draft.trim() !== "" && draft.trim() !== original });
  }
  return { ...state, step: "draft", cleanRows: rows, cleanLevel: level, error: "" };
}

export async function runToolFlow(state: ToolState, event: ToolEvent, services: ToolServices): Promise<ToolState> {
  switch (event.type) {
    case "START_CREATE":
      return { ...INITIAL_TOOL, step: "collect", mode: "create", createInput: event.source === "json" ? "json" : "text", ...(event.source === "video" || event.source === "language-reactor" ? { createOrigin: { type: event.source, name: event.source === "video" ? "video/âm thanh" : "Language Reactor/phụ đề" } } : {}) };
    case "START_RESEGMENT":
      return { ...INITIAL_TOOL, step: "collect", mode: "resegment" };
    case "START_ENRICH":
      return { ...INITIAL_TOOL, step: "collect", mode: "enrich" };
    case "START_CLEAN":
      return { ...INITIAL_TOOL, step: "collect", mode: "clean" };
    case "CHAT_START": {
      const start: ToolEvent = event.mode === "resegment" ? { type: "START_RESEGMENT" } : event.mode === "enrich" ? { type: "START_ENRICH" } : { type: "START_CLEAN" };
      let next = await runToolFlow(state, start, services);
      next = await runToolFlow(next, { type: "SELECT_LESSON", lessonId: event.lessonId }, services);
      if (next.lessonId !== event.lessonId) return next;
      if (event.mode === "resegment") return runToolFlow(next, { type: "SUBMIT_RESEGMENT", text: next.draftText }, services);
      if (event.mode === "enrich") {
        const picked = next.enrichRows.filter((r) => r.selected).map((r) => r.sentenceNumber);
        return buildEnrichDrafts(next, services, picked.length ? picked : next.enrichRows.map((r) => r.sentenceNumber));
      }
      const picked = next.cleanRows.filter((r) => r.selected).map((r) => r.sentenceNumber);
      return buildCleanDrafts(next, services, picked.length ? picked : next.cleanRows.map((r) => r.sentenceNumber), "light");
    }
    case "SUBMIT_CREATE": {
      if (state.step !== "collect" || state.mode !== "create") return state;
      // Bare JSON pasted into the text tab must never line-split (#252 regression):
      // route lesson-shape JSON to the JSON validator/confirm flow.
      const json = detectLessonJson(event.text);
      if (json) return runToolFlow({ ...state, createInput: "json" }, { type: "SUBMIT_CREATE_JSON", json }, services);
      const v = validateText(event.text);
      if (v.error) return { ...state, title: event.title, draftText: event.text, error: v.error };
      return { ...state, step: "confirm", title: event.title, draftText: event.text, sentences: v.sentences, error: "" };
    }
    case "SUBMIT_CREATE_JSON": {
      if (state.step !== "collect" || state.mode !== "create") return state;
      const v = validateCreateJson(event.json);
      if (v.error) return { ...state, createInput: "json", draftText: event.json, error: v.error };
      return { ...state, step: "confirm", createInput: "json", title: v.title, draftText: event.json, sentences: v.sentences, createLangPair: v.langPair, createOrigin: v.origin, createMetadata: v.metadata, warnings: v.warnings, error: "" };
    }
    case "SELECT_LESSON": {
      if (state.step !== "collect" || (state.mode !== "resegment" && state.mode !== "enrich" && state.mode !== "clean")) return state;
      const lesson = services.listLessons().find((l) => l.id === event.lessonId);
      if (!lesson) return { ...state, error: "Không tìm thấy bài đó trong thư viện." };
      if (state.mode === "enrich") {
        return {
          ...state, lessonId: lesson.id, lessonTitle: lesson.title, oldCount: lesson.pairs.length, error: "",
          enrichRows: lesson.pairs.map((p, i) => ({ sentenceNumber: i + 1, english: p.english, oldVi: p.vietnamese, draft: p.vietnamese, reason: "", source: "manual", selected: !p.vietnamese.trim(), longSource: p.english.length > 500 })),
          draftText: lesson.pairs.map((p) => p.vietnamese ? `${p.english} | ${p.vietnamese}` : p.english).join("\n"),
        };
      }
      if (state.mode === "clean") {
        return {
          ...state, lessonId: lesson.id, lessonTitle: lesson.title, oldCount: lesson.pairs.length, error: "",
          cleanRows: lesson.pairs.map((p, i) => { const original = p.english.trim(); const draft = stripFillersAndStutters(original); return { sentenceNumber: i + 1, original, draft, source: "light", reason: "", selected: draft !== original }; }),
        };
      }
      return {
        ...state, lessonId: lesson.id, lessonTitle: lesson.title, oldCount: lesson.pairs.length, error: "",
        draftText: lesson.pairs.map((p) => p.vietnamese ? `${p.english} | ${p.vietnamese}` : p.english).join("\n"),
      };
    }
    case "SUBMIT_RESEGMENT": {
      if (state.step !== "collect" || state.mode !== "resegment") return state;
      if (!state.lessonId) return { ...state, error: "Hãy chọn một bài trước." };
      const v = validateText(event.text);
      if (v.error) return { ...state, draftText: event.text, error: v.error };
      return { ...state, step: "confirm", draftText: event.text, sentences: v.sentences, error: "" };
    }
    case "SUBMIT_ENRICH_SELECTION": {
      if (state.step !== "collect" || state.mode !== "enrich") return state;
      if (!state.lessonId) return { ...state, error: "Hãy chọn một bài trước." };
      return buildEnrichDrafts(state, services, event.sentenceNumbers);
    }
    case "SUBMIT_ENRICH_DRAFTS": {
      if (state.step !== "draft" || state.mode !== "enrich") return state;
      const edits = new Map(event.rows.map((r) => [r.sentenceNumber, r]));
      const rows = state.enrichRows.map((r) => { const e = edits.get(r.sentenceNumber); return e ? { ...r, draft: e.draft, selected: e.selected } : r; });
      const bad = rows.find((r) => r.selected && !r.draft.trim());
      if (bad) return { ...state, enrichRows: rows, error: `Câu ${bad.sentenceNumber} chưa có bản dịch. Điền bản nháp hoặc bỏ chọn câu đó.` };
      if (!rows.some((r) => r.selected)) return { ...state, enrichRows: rows, error: "Hãy chọn ít nhất một câu để ghi." };
      return { ...state, step: "confirm", enrichRows: rows, error: "" };
    }
    case "SUBMIT_CLEAN_SELECTION": {
      if (state.step !== "collect" || state.mode !== "clean") return state;
      if (!state.lessonId) return { ...state, error: "Hãy chọn một bài trước." };
      return buildCleanDrafts(state, services, event.sentenceNumbers, event.level === "standard" ? "standard" : "light");
    }
    case "SUBMIT_CLEAN_DRAFTS": {
      if (state.step !== "draft" || state.mode !== "clean") return state;
      const edits = new Map(event.rows.map((r) => [r.sentenceNumber, r]));
      const rows = state.cleanRows.map((r) => { const e = edits.get(r.sentenceNumber); return e ? { ...r, draft: e.draft, selected: e.selected } : r; });
      const bad = rows.find((r) => r.selected && !r.draft.trim());
      if (bad) return { ...state, cleanRows: rows, error: `Câu ${bad.sentenceNumber} chưa có bản đã dọn. Điền bản nháp hoặc bỏ chọn câu đó.` };
      const gated = rows.find((r) => r.selected && !passesCleanGate(r.original, r.draft));
      if (gated) return { ...state, cleanRows: rows, error: `Câu ${gated.sentenceNumber} lệch độ dài quá mức so với bản gốc, không ghi được. Sửa lại hoặc bỏ chọn câu đó.` };
      if (!rows.some((r) => r.selected && r.draft.trim() !== r.original.trim())) return { ...state, cleanRows: rows, error: "Hãy chọn ít nhất một câu có thay đổi để ghi." };
      return { ...state, step: "confirm", cleanRows: rows, error: "" };
    }
    case "BACK_TO_DRAFT":
      if (state.step !== "confirm" || (state.mode !== "enrich" && state.mode !== "clean")) return state;
      return { ...state, step: "draft", error: "" };
    case "CONFIRM":
      if (state.step !== "confirm") return state;
      return execute(state, services);
    case "RETRY":
      if (state.step !== "failed") return state;
      return execute(state, services);
    case "BACK_TO_COLLECT":
      if (state.step !== "confirm") return state;
      return { ...state, step: (state.mode === "enrich" || state.mode === "clean") ? "draft" : "collect", error: "" };
    case "REQUEST_RESTORE":
      if (state.step !== "done" || state.restored) return state;
      if (state.mode === "resegment") return { ...state, step: "restoreConfirm", error: "" };
      if (state.mode === "enrich" && state.enrichSnapshot.some((s) => s.oldVi.trim())) return { ...state, step: "restoreConfirm", error: "" };
      return state;
    case "RESTORE_CANCEL":
      if (state.step !== "restoreConfirm") return state;
      return { ...state, step: "done", error: "" };
    case "RESTORE_CONFIRM": {
      if (state.step !== "restoreConfirm") return state;
      const working: ToolState = { ...state, step: "working", error: "" };
      try {
        if (state.mode === "enrich") {
          const updates = state.enrichSnapshot.filter((s) => s.oldVi.trim()).map((s) => ({ sentenceNumber: s.sentenceNumber, translation: s.oldVi }));
          const r = enrichLessonTranslations(services.ports, { lessonId: state.lessonId || state.resultLessonId, updates });
          if (!r.ok) return { ...working, step: "failed", error: r.error };
          return { ...working, step: "done", restored: true, enrichSnapshot: [], unrestorableCount: 0 };
        }
        const r = restoreLessonBackup(services.ports, state.resultLessonId || state.lessonId);
        if (!r.ok) return { ...working, step: "failed", error: r.error };
        return { ...working, step: "done", restored: true, resultCount: r.sentenceCount };
      } catch (e) {
        return { ...working, step: "failed", error: e instanceof Error ? e.message : "Không khôi phục được bản cũ." };
      }
    }
    case "CANCEL":
      return INITIAL_TOOL;
  }
}

import { createLessonFromPairs, enrichLessonTranslations, resegmentLessonSentences, restoreLessonBackup, type ExternalToolsPorts, type ExternalSentence } from "../../external-tools.ts";
import { parseLines } from "../../lessons.ts";

export const TOOL_STEPS = ["idle", "collect", "draft", "confirm", "working", "done", "failed", "restoreConfirm"] as const;
export type ToolStep = (typeof TOOL_STEPS)[number];
export type ToolMode = "create" | "resegment" | "enrich";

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
};

export type ToolEvent =
  | { type: "START_CREATE" }
  | { type: "START_RESEGMENT" }
  | { type: "START_ENRICH" }
  | { type: "SUBMIT_CREATE"; title: string; text: string }
  | { type: "SELECT_LESSON"; lessonId: string }
  | { type: "SUBMIT_ENRICH_SELECTION"; sentenceNumbers: number[] }
  | { type: "SUBMIT_ENRICH_DRAFTS"; rows: { sentenceNumber: number; draft: string; selected: boolean }[] }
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
};

export const INITIAL_TOOL: ToolState = {
  v: 1, step: "idle", mode: null, title: "", draftText: "", lessonId: "", lessonTitle: "",
  oldCount: 0, sentences: [], resultLessonId: "", resultTitle: "", resultCount: 0, restored: false, error: "",
  enrichRows: [], enrichSnapshot: [], unrestorableCount: 0,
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

function execute(state: ToolState, services: ToolServices): ToolState {
  const working: ToolState = { ...state, step: "working", error: "" };
  try {
    if (state.mode === "create") {
      const r = createLessonFromPairs({ ...(state.title.trim() ? { title: state.title.trim() } : {}), sentences: state.sentences }, services.ports);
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
  if (services.draftViaWorker) {
    try {
      const out = await services.draftViaWorker(picked.map((p) => ({ id: p.n, en: p.en, vi: "" })));
      for (const s of out ?? []) if (wanted.has(s.id) && s.vi?.trim()) byWorker.set(s.id, { vi: s.vi, reason: s.reason ?? "" });
    } catch { /* fall through to browser/manual */ }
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
    return {
      sentenceNumber: p.n, english: p.en, oldVi: p.vi,
      draft: w?.vi ?? b ?? p.vi, reason: w?.reason ?? "", source: w ? "worker" : b ? "browser" : "manual",
      selected: true, longSource: p.en.length > 500 || p.vi.length > 500,
    };
  });
  return { ...state, step: "draft", enrichRows: rows, error: "" };
}

export async function runToolFlow(state: ToolState, event: ToolEvent, services: ToolServices): Promise<ToolState> {
  switch (event.type) {
    case "START_CREATE":
      return { ...INITIAL_TOOL, step: "collect", mode: "create" };
    case "START_RESEGMENT":
      return { ...INITIAL_TOOL, step: "collect", mode: "resegment" };
    case "START_ENRICH":
      return { ...INITIAL_TOOL, step: "collect", mode: "enrich" };
    case "SUBMIT_CREATE": {
      if (state.step !== "collect" || state.mode !== "create") return state;
      const v = validateText(event.text);
      if (v.error) return { ...state, title: event.title, draftText: event.text, error: v.error };
      return { ...state, step: "confirm", title: event.title, draftText: event.text, sentences: v.sentences, error: "" };
    }
    case "SELECT_LESSON": {
      if (state.step !== "collect" || (state.mode !== "resegment" && state.mode !== "enrich")) return state;
      const lesson = services.listLessons().find((l) => l.id === event.lessonId);
      if (!lesson) return { ...state, error: "Không tìm thấy bài đó trong thư viện." };
      if (state.mode === "enrich") {
        return {
          ...state, lessonId: lesson.id, lessonTitle: lesson.title, oldCount: lesson.pairs.length, error: "",
          enrichRows: lesson.pairs.map((p, i) => ({ sentenceNumber: i + 1, english: p.english, oldVi: p.vietnamese, draft: p.vietnamese, reason: "", source: "manual", selected: !p.vietnamese.trim(), longSource: p.english.length > 500 })),
          draftText: lesson.pairs.map((p) => p.vietnamese ? `${p.english} | ${p.vietnamese}` : p.english).join("\n"),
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
    case "BACK_TO_DRAFT":
      if (state.step !== "confirm" || state.mode !== "enrich") return state;
      return { ...state, step: "draft", error: "" };
    case "CONFIRM":
      if (state.step !== "confirm") return state;
      return execute(state, services);
    case "RETRY":
      if (state.step !== "failed") return state;
      return execute(state, services);
    case "BACK_TO_COLLECT":
      if (state.step !== "confirm") return state;
      return { ...state, step: state.mode === "enrich" ? "draft" : "collect", error: "" };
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

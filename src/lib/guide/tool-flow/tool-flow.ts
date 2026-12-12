import { createLessonFromPairs, resegmentLessonSentences, restoreLessonBackup, type ExternalToolsPorts, type ExternalSentence } from "../../external-tools.ts";
import { parseLines } from "../../lessons.ts";

export const TOOL_STEPS = ["idle", "collect", "confirm", "working", "done", "failed", "restoreConfirm"] as const;
export type ToolStep = (typeof TOOL_STEPS)[number];
export type ToolMode = "create" | "resegment";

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
};

export type ToolEvent =
  | { type: "START_CREATE" }
  | { type: "START_RESEGMENT" }
  | { type: "SUBMIT_CREATE"; title: string; text: string }
  | { type: "SELECT_LESSON"; lessonId: string }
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
  listLessons: () => { id: string; title: string; pairs: { english: string; vietnamese: string }[] }[];
};

export const INITIAL_TOOL: ToolState = {
  v: 1, step: "idle", mode: null, title: "", draftText: "", lessonId: "", lessonTitle: "",
  oldCount: 0, sentences: [], resultLessonId: "", resultTitle: "", resultCount: 0, restored: false, error: "",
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
    const r = resegmentLessonSentences(services.ports, { lessonId: state.lessonId, sentences: state.sentences.map((s) => ({ text: s.text, translation: s.translation })), preserveOriginalBackup: true });
    if (!r.ok) return { ...working, step: "failed", error: r.error };
    return { ...working, step: "done", resultLessonId: r.lessonId, resultCount: r.sentenceCount, restored: false };
  } catch (e) {
    return { ...working, step: "failed", error: e instanceof Error ? e.message : "Không ghi được bài." };
  }
}

export async function runToolFlow(state: ToolState, event: ToolEvent, services: ToolServices): Promise<ToolState> {
  switch (event.type) {
    case "START_CREATE":
      return { ...INITIAL_TOOL, step: "collect", mode: "create" };
    case "START_RESEGMENT":
      return { ...INITIAL_TOOL, step: "collect", mode: "resegment" };
    case "SUBMIT_CREATE": {
      if (state.step !== "collect" || state.mode !== "create") return state;
      const v = validateText(event.text);
      if (v.error) return { ...state, title: event.title, draftText: event.text, error: v.error };
      return { ...state, step: "confirm", title: event.title, draftText: event.text, sentences: v.sentences, error: "" };
    }
    case "SELECT_LESSON": {
      if (state.step !== "collect" || state.mode !== "resegment") return state;
      const lesson = services.listLessons().find((l) => l.id === event.lessonId);
      if (!lesson) return { ...state, error: "Không tìm thấy bài đó trong thư viện." };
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
    case "CONFIRM":
      if (state.step !== "confirm") return state;
      return execute(state, services);
    case "RETRY":
      if (state.step !== "failed") return state;
      return execute(state, services);
    case "BACK_TO_COLLECT":
      if (state.step !== "confirm") return state;
      return { ...state, step: "collect", error: "" };
    case "REQUEST_RESTORE":
      if (state.step !== "done" || state.mode !== "resegment" || state.restored) return state;
      return { ...state, step: "restoreConfirm", error: "" };
    case "RESTORE_CANCEL":
      if (state.step !== "restoreConfirm") return state;
      return { ...state, step: "done", error: "" };
    case "RESTORE_CONFIRM": {
      if (state.step !== "restoreConfirm") return state;
      const working: ToolState = { ...state, step: "working", error: "" };
      try {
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

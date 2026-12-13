import type { ToolState } from "./tool-flow.ts";

// TOOL_STEPS/INITIAL_TOOL live here (not tool-flow.ts) so the home chunk,
// which statically imports this storage module, does not pull the whole
// tool-flow module (external-tools core) into initial JS (perf gate).
export const TOOL_STEPS = ["idle", "collect", "draft", "confirm", "working", "done", "failed", "restoreConfirm"] as const;

export const INITIAL_TOOL: ToolState = {
  v: 1, step: "idle", mode: null, title: "", draftText: "", lessonId: "", lessonTitle: "",
  oldCount: 0, sentences: [], resultLessonId: "", resultTitle: "", resultCount: 0, restored: false, error: "",
  enrichRows: [], enrichSnapshot: [], unrestorableCount: 0, cleanRows: [], cleanLevel: "light", createInput: "text",
};

export const TOOL_STORAGE_KEY = "kwankii:guide-flow:tool";

function isSentence(v: unknown): boolean {
  return typeof v === "object" && v !== null && typeof (v as { text?: unknown }).text === "string";
}

export function loadTool(raw: string | null): { state: ToolState; reset: boolean } {
  if (!raw) return { state: INITIAL_TOOL, reset: false };
  try {
    const value = JSON.parse(raw) as Partial<ToolState> | null;
    const ok =
      value?.v === 1 &&
      typeof value.step === "string" && (TOOL_STEPS as readonly string[]).includes(value.step) &&
      (value.mode === null || value.mode === "create" || value.mode === "resegment" || value.mode === "enrich" || value.mode === "clean") &&
      typeof value.title === "string" && typeof value.draftText === "string" &&
      typeof value.lessonId === "string" && typeof value.lessonTitle === "string" &&
      typeof value.oldCount === "number" && Array.isArray(value.sentences) && value.sentences.every(isSentence) &&
      typeof value.resultLessonId === "string" && typeof value.resultTitle === "string" &&
      typeof value.resultCount === "number" && typeof value.restored === "boolean" && typeof value.error === "string" &&
      (value.enrichRows === undefined || (Array.isArray(value.enrichRows) && value.enrichRows.every((r) => typeof (r as { sentenceNumber?: unknown })?.sentenceNumber === "number" && typeof (r as { draft?: unknown })?.draft === "string"))) &&
      (value.enrichSnapshot === undefined || Array.isArray(value.enrichSnapshot)) &&
      (value.cleanRows === undefined || (Array.isArray(value.cleanRows) && value.cleanRows.every((r) => typeof (r as { sentenceNumber?: unknown })?.sentenceNumber === "number" && typeof (r as { draft?: unknown })?.draft === "string" && typeof (r as { original?: unknown })?.original === "string"))) &&
      (value.cleanLevel === undefined || value.cleanLevel === "light" || value.cleanLevel === "standard") && (value.createInput === undefined || value.createInput === "text" || value.createInput === "json");
    if (!ok) return { state: INITIAL_TOOL, reset: true };
    // A persisted "working" step never finished; show it as failed so the learner can retry or leave.
    const state = { ...INITIAL_TOOL, ...value } as ToolState;
    if (state.step === "working") return { state: { ...state, step: "failed", error: "Lần ghi trước bị dừng giữa chừng. Bấm Thử lại hoặc Hủy, không ghi." }, reset: false };
    return { state, reset: false };
  } catch {
    return { state: INITIAL_TOOL, reset: true };
  }
}

export const saveTool = (state: ToolState) => JSON.stringify(state);

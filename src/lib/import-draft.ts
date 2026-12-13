import type { SentencePair } from "./lessons.ts";

/**
 * Standalone draft store for /import (ADR 0163 decisions 5-6, batch B3-prep).
 * Not wired into webmcp-tools.ts or the /import page yet (B3 integration
 * happens once B1 lands). Holds an as-validated payload until the user
 * confirms via the existing Save button (createLessonFromPairs).
 */

export type DraftPairAudio = NonNullable<SentencePair["clip"]> & {
  blobUrl?: string;
  objectUrl?: string;
  [key: string]: unknown;
};

export type DraftPair = Omit<SentencePair, "clip"> & {
  clip?: { startMs: number; endMs: number };
  /** Session-only audio with a blob/object URL (ADR 0163 Q2); stripped on serialize. */
  audio?: DraftPairAudio & Record<string, unknown>;
  blobUrl?: string;
  objectUrl?: string;
  [key: string]: unknown;
};

export type ImportDraftSourceMeta = {
  title?: string;
  origin?: { url?: string; type?: string };
  langPair?: unknown;
  [key: string]: unknown;
};

export type ImportDraft = {
  draftId: string;
  pairs: DraftPair[];
  warnings: string[];
  source: ImportDraftSourceMeta;
  createdAt: string;
};

export const EMPTY_IMPORT_DRAFT: ImportDraft | null = null;
export const IMPORT_DRAFT_STORAGE_KEY = "kwantalk:import-draft:v1";
export const PREVIOUS_DRAFT_DISCARDED = "previous draft discarded";

export type DraftStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export type ImportDraftStoreDeps = {
  storage?: DraftStorage | null;
  makeId?: () => string;
  now?: () => string;
};

function defaultStorage(): DraftStorage | null {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null;
  }
}

/** Recursively strip blobUrl/objectUrl keys (session-only object URLs). */
export function stripSessionUrls<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripSessionUrls(v)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "blobUrl" || k === "objectUrl" || k === "blobURL") continue;
      out[k] = stripSessionUrls(v);
    }
    return out as T;
  }
  return value;
}

export function serializeImportDraft(draft: ImportDraft): string {
  return JSON.stringify(stripSessionUrls(draft));
}

export function parseImportDraft(raw: string | null | undefined): ImportDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ImportDraft;
    if (!parsed || typeof parsed !== "object" || typeof parsed.draftId !== "string" || !Array.isArray(parsed.pairs)) return null;
    return {
      ...parsed,
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
      source: parsed.source && typeof parsed.source === "object" ? parsed.source : {},
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
    };
  } catch {
    return null;
  }
}

export function createImportDraftId(makeId?: () => string): string {
  if (makeId) return makeId();
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export class ImportDraftStore {
  private current: ImportDraft | null = null;
  private readonly storage: DraftStorage | null;
  private readonly makeId?: () => string;
  private readonly now?: () => string;

  constructor(deps: ImportDraftStoreDeps = {}) {
    this.storage = deps.storage === undefined ? defaultStorage() : deps.storage;
    this.makeId = deps.makeId;
    this.now = deps.now;
  }

  /** Hydrate from storage; corrupt/missing JSON yields the safe empty state. */
  load(): ImportDraft | null {
    try {
      const raw = this.storage?.getItem(IMPORT_DRAFT_STORAGE_KEY) ?? null;
      this.current = parseImportDraft(raw);
    } catch {
      this.current = null;
    }
    return this.current;
  }

  get(): ImportDraft | null {
    return this.current;
  }

  /**
   * Replace any existing draft. Returns whether a previous draft was
   * discarded so callers can surface PREVIOUS_DRAFT_DISCARDED.
   */
  set(input: { pairs: DraftPair[]; warnings?: string[]; source?: ImportDraftSourceMeta }): {
    draft: ImportDraft;
    previousDiscarded: boolean;
    warnings: string[];
  } {
    const previousDiscarded = this.current !== null;
    const warnings = [...(input.warnings ?? [])];
    if (previousDiscarded) warnings.push(PREVIOUS_DRAFT_DISCARDED);
    const draft: ImportDraft = {
      draftId: createImportDraftId(this.makeId),
      pairs: input.pairs,
      warnings,
      source: input.source ?? {},
      createdAt: this.now ? this.now() : new Date().toISOString(),
    };
    this.current = draft;
    try {
      this.storage?.setItem(IMPORT_DRAFT_STORAGE_KEY, serializeImportDraft(draft));
    } catch {
      // Quota/unavailable storage: in-memory draft remains usable.
    }
    return { draft, previousDiscarded, warnings };
  }

  /** Replace pairs in place (companion-tool edits); session blobUrls stay in memory only. */
  updatePairs(pairs: DraftPair[]): ImportDraft | null {
    if (!this.current) return null;
    this.current = { ...this.current, pairs };
    try { this.storage?.setItem(IMPORT_DRAFT_STORAGE_KEY, serializeImportDraft(this.current)); } catch { /* in-memory remains */ }
    return this.current;
  }

  clear(): void {
    this.current = null;
    try {
      this.storage?.removeItem(IMPORT_DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

/** Module-level singleton for the /import tab session. */
export const importDraftStore = new ImportDraftStore();

export function getImportDraft(): ImportDraft | null {
  return importDraftStore.load() ?? importDraftStore.get();
}
export function setImportDraft(input: Parameters<ImportDraftStore["set"]>[0]) {
  return importDraftStore.set(input);
}
export function clearImportDraft(): void {
  importDraftStore.clear();
}

/**
 * B3 integration adapter (not yet wired): shape the WebMCP import tool
 * will return once B1 lands (ADR 0163 decision 5). The tool will validate,
 * call setImportDraft, then return draftReadyForConfirmation(result).
 */
export function draftReadyForConfirmation(result: ReturnType<ImportDraftStore["set"]>) {
  return {
    status: "draft_ready_for_confirmation" as const,
    draftId: result.draft.draftId,
    sentenceCount: result.draft.pairs.length,
    warnings: result.warnings,
    nextAction: "confirm_import_then_record_tab_audio" as const,
  };
}
export type DraftReadyForConfirmation = ReturnType<typeof draftReadyForConfirmation>;

// --- ADR 0163 B4 companion tools (pure over the draft store) ---
export type FocusSentenceResult =
  | { ok: true; sentenceIndex: number; sentenceCount: number; text: string; translation: string; clip?: { startMs: number; endMs: number }; speakingNotes?: unknown; imageUrl?: string; visualRef?: string; audio?: Record<string, unknown> }
  | { ok: false; error: string };
export function focusDraftSentence(store: ImportDraftStore, sentenceIndex: unknown): FocusSentenceResult {
  const draft = store.get();
  if (!draft) return { ok: false, error: "no import draft: call import_lesson_from_external_source first" };
  const n = draft.pairs.length;
  if (typeof sentenceIndex !== "number" || !Number.isInteger(sentenceIndex) || sentenceIndex < 0 || sentenceIndex >= n)
    return { ok: false, error: `sentenceIndex out of bounds: ${String(sentenceIndex)} (draft has ${n} sentence(s), valid 0..${Math.max(0, n - 1)})` };
  const pair = draft.pairs[sentenceIndex];
  return { ok: true, sentenceIndex, sentenceCount: n, text: pair.english, translation: pair.vietnamese ?? "", ...(pair.clip ? { clip: { ...pair.clip } } : {}), ...(pair.speakingNotes ? { speakingNotes: pair.speakingNotes } : {}), ...(pair.imageUrl ? { imageUrl: pair.imageUrl } : {}), ...(pair.visualRef ? { visualRef: pair.visualRef } : {}), ...(pair.audio ? { audio: { ...(pair.audio as Record<string, unknown>) } } : {}) };
}

export type SetSentenceTrimInput = { sentenceIndex?: unknown; trimStartMs?: unknown; trimEndMs?: unknown; status?: unknown };
export function setDraftSentenceAudioTrim(store: ImportDraftStore, input: SetSentenceTrimInput): { ok: boolean; error?: string; sentenceIndex?: number; audio?: Record<string, unknown>; clip?: { startMs: number; endMs: number } } {
  const draft = store.get();
  if (!draft) return { ok: false, error: "no import draft: call import_lesson_from_external_source first" };
  const idx = input.sentenceIndex;
  const n = draft.pairs.length;
  if (typeof idx !== "number" || !Number.isInteger(idx) || idx < 0 || idx >= n)
    return { ok: false, error: `sentenceIndex out of bounds: ${String(idx)} (draft has ${n} sentence(s), valid 0..${Math.max(0, n - 1)})` };
  const num = (v: unknown, name: string) => {
    if (v === undefined) return undefined;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`${name} must be a finite number >= 0`);
    return Math.round(v);
  };
  let trimStartMs: number | undefined, trimEndMs: number | undefined;
  try { trimStartMs = num(input.trimStartMs, "trimStartMs"); trimEndMs = num(input.trimEndMs, "trimEndMs"); }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "invalid trim" }; }
  if (trimStartMs !== undefined && trimEndMs !== undefined && trimEndMs < trimStartMs)
    return { ok: false, error: "trimEndMs must be >= trimStartMs" };
  if (input.status !== undefined && input.status !== "recorded" && input.status !== "verified" && input.status !== "pending")
    return { ok: false, error: "status must be 'recorded' or 'verified' (or 'pending')" };
  const pair = draft.pairs[idx];
  const prevAudio = (pair.audio ?? {}) as Record<string, unknown>;
  const changingAudio = trimStartMs !== undefined || trimEndMs !== undefined;
  // Re-record/trim of a verified sentence drops it back to recorded unless caller explicitly verifies.
  const status = input.status !== undefined ? input.status : changingAudio && prevAudio.status === "verified" ? "recorded" : prevAudio.status;
  const audio: Record<string, unknown> = {
    ...prevAudio,
    ...(trimStartMs !== undefined ? { trimStartMs } : {}),
    ...(trimEndMs !== undefined ? { trimEndMs } : {}),
    ...(status !== undefined ? { status } : {}),
    ...((trimStartMs !== undefined || trimEndMs !== undefined) && status === "recorded" ? { recordedAt: new Date().toISOString() } : {}),
  };
  const start = trimStartMs ?? (typeof audio.trimStartMs === "number" ? audio.trimStartMs : pair.clip?.startMs);
  const end = trimEndMs ?? (typeof audio.trimEndMs === "number" ? audio.trimEndMs : pair.clip?.endMs);
  const clip = start !== undefined && end !== undefined && end >= start ? { startMs: start, endMs: end } : pair.clip;
  const nextPair: DraftPair = { ...pair, audio: audio as DraftPair["audio"], ...(clip ? { clip } : {}) };
  const pairs = draft.pairs.map((p, i) => (i === idx ? nextPair : p));
  store.updatePairs(pairs);
  return { ok: true, sentenceIndex: idx, audio, ...(clip ? { clip } : {}) };
}


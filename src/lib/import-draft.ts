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

import {
  cleanLessonRepetitions,
  createLessonFromPairs,
  enrichLessonTranslations,
  resegmentLessonSentences,
  type CleanLessonRepetitionsInput,
  type CreateLessonFromPairsInput,
  type EnrichLessonTranslationsInput,
  type ExternalToolsPorts,
  type ResegmentInput,
} from "./external-tools.ts";
import { draftReadyForConfirmation, focusDraftSentence, importDraftStore, setDraftSentenceAudioTrim, stripSessionUrls, type ImportDraftStore } from "./import-draft.ts";

/**
 * WebMCP adapter (ADR 0148, PO-W5 đợt 5): thin registration of the four
 * external-tools cores onto `document.modelContext` (Chrome Origin Trial,
 * https://developer.chrome.com/docs/ai/webmcp/imperative-api). Progressive
 * enhancement only — where modelContext is absent nothing is registered and
 * the cores stay callable from the in-app import UI.
 */

/** Structural subset of the WebMCP imperative API; avoids a webmcp-types dep. */
export type WebMcpToolAnnotations = {
  readOnlyHint: boolean;
  consequentialHint: boolean;
  untrustedContentHint: boolean;
};

export type WebMcpToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: WebMcpToolAnnotations;
  execute: (input: never) => Promise<unknown>;
};

export type WebMcpModelContext = {
  registerTool: (tool: WebMcpToolDefinition, options?: { signal?: AbortSignal }) => Promise<unknown>;
};

/** User confirmation shown before any write; resolves false on cancel/dismiss. */
export type WebMcpConfirm = (summary: { title: string; detail: string }) => Promise<boolean>;

export type WebMcpRegistration = { supported: boolean; abort: () => void };

const ANNOTATIONS: WebMcpToolAnnotations = {
  readOnlyHint: false,
  consequentialHint: true,
  untrustedContentHint: true,
};

export const WEBMCP_CANCELLED = "cancelled: user declined the confirmation; nothing was written";

function lessonTitle(ports: ExternalToolsPorts, lessonId: unknown): string {
  if (typeof lessonId !== "string") return "";
  return ports.getStore().lessons.find((lesson) => lesson.id === lessonId)?.title ?? "";
}

function countOf(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/**
 * Builds the four tool definitions. Each execute first asks `confirm` with a
 * one-line summary (sentence counts / lesson title); only on confirmation is
 * the matching core called. A declined confirmation writes nothing and
 * returns `{ ok: false, error: WEBMCP_CANCELLED }`.
 */
export function buildWebMcpTools(ports: ExternalToolsPorts, confirm: WebMcpConfirm, draftStore: ImportDraftStore = importDraftStore): WebMcpToolDefinition[] {
  const guard = async (title: string, detail: string): Promise<boolean> => confirm({ title, detail });

  return [
    {
      name: "import_lesson_from_external_source",
      description:
        "Stages a new lesson from sentences supplied by an external source (subtitles, transcript, another AI) into the /import preview draft. " +
        "Nothing is saved as a lesson: the user confirms in /import (Save) and may then record tab audio. Sentence times are clip.startMs/endMs in milliseconds. Returns {status:\"draft_ready_for_confirmation\",draftId,sentenceCount,warnings,nextAction}.",
      annotations: ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Lesson title; derived from the first sentence when omitted." },
          sourceName: { type: "string", description: "Provenance author/channel name; stored as origin.name." },
          sourceUrl: { type: "string", description: "Source URL (alias for origin.url)." },
          sourceType: { type: "string", description: "Source kind (alias for origin.type), e.g. 'youtube', 'facebook_reel', 'ted'." },
          language: { type: "string", description: "Practice language code (alias for langPair.practice)." },
          targetLanguage: { type: "string", description: "Meaning language code (alias for langPair.meaning)." },
          durationMs: { type: "number", description: "Source duration in milliseconds; clip ends beyond it are clamped with a warning." },
          level: { type: "string", enum: ["beginner", "intermediate", "advanced"] },
          topicTags: { type: "array", items: { type: "string" } },
          metadata: { type: "object", properties: { channelOrAuthor: { type: "string", description: "Author/channel; stored in metadata and origin.name." }, channelName: { type: "string", description: "Alias for channelOrAuthor when the latter is absent." }, url: { type: "string", description: "Source URL; used as origin.url when sourceUrl/origin.url absent (http upgraded to https with warning)." }, publishDate: { type: "string", description: "Publish date; stored as metadata.publishedAt." }, publishedAt: { type: "string", description: "Alias for publishDate." }, topic: { type: "string", description: "Free-text topic; stored as a single metadata.topicTags entry when topicTags absent." }, transcriptCoverageEndMs: { type: "number", description: "End (ms) up to which the transcript covers the source; clips ending beyond it produce ONE warning (clips kept)." }, timingMode: { type: "string", description: "e.g. 'estimated_sequential'; preserved in metadata.timingMode and marks clips as estimates." }, durationMs: { type: "number" }, level: { type: "string" }, topicTags: { type: "array", items: { type: "string" } }, thumbnailUrl: { type: "string" }, recordingGuide: { type: "object", properties: { mode: { type: "string", enum: ["tab-audio"] }, autoAdvance: { type: "boolean" }, loopSentence: { type: "boolean" } } } } },
          coverImageUrl: { type: "string", description: "Cover image URL (https or clean relative); stored on the lesson." },
          sentences: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                text: { type: "string", description: "Sentence text in the practice language." },
                translation: { type: "string", description: "Sentence translation in the meaning language." },
                clip: {
                  type: "object",
                  properties: {
                    startMs: { type: "number", description: "Clip start in milliseconds." },
                    endMs: { type: "number", description: "Clip end in milliseconds." },
                  },
                  required: ["startMs", "endMs"],
                },
                clipStartMs: { type: "number", description: "Clip start in milliseconds (alias for clip.startMs)." },
                clipEndMs: { type: "number", description: "Clip end in milliseconds (alias for clip.endMs)." },
                startMs: { type: "number", description: "Bare clip start in milliseconds (used when clip/clipStartMs absent)." },
                endMs: { type: "number", description: "Bare clip end in milliseconds (used when clip/clipEndMs absent)." },
                index: { anyOf: [{ type: "integer", minimum: 1, description: "1-based external ordering hint (e.g. Facebook Reel index); stringified as sentence id when id absent. Duplicates/gaps warn, never fail." }, { type: "string" }] },
                visualRef: { type: "string", description: "Non-URL visual tag/caption (e.g. 'image_agent_tag_123'); kept verbatim, never treated as a URL." },
                id: { anyOf: [{ type: "string", description: "Optional stable sentence id (e.g. 's-01'); kept verbatim." }, { type: "number", description: "Numeric sentence id (e.g. 1); stringified and kept." }] },
                highlightWords: { type: "array", items: { type: "string" }, description: "Phrases to highlight in the practice text." },
                targetHighlightWords: { type: "array", items: { type: "string" }, description: "Phrases to highlight in the target-language translation." },
                speakingNotes: { anyOf: [{ type: "string", description: "Plain-text speaking note; stored as speakingNotes.focus." }, { type: "object", properties: { focus: { type: "string" }, ipaHint: { type: "string" }, stressCues: { type: "array", items: { type: "string" } } }, description: "Pronunciation coaching: focus and/or ipaHint." }] },
              },
              required: ["text"],
            },
          },
          langPair: {
            type: "object",
            properties: {
              practice: { type: "string", description: "Language code being practised, e.g. 'en'." },
              meaning: { type: "string", description: "Language code for translations, e.g. 'vi'." },
            },
            required: ["practice", "meaning"],
          },
          tags: { type: "array", items: { type: "string" } },
          origin: {
            type: "object",
            properties: {
              url: { type: "string", description: "Source URL the sentences came from." },
              type: { type: "string", description: "Source kind, e.g. 'subtitle', 'transcript', 'external-ai'." },
                name: { type: "string", description: "Source author/channel name." },
            },
          },
        },
        required: ["sentences"],
      },
      execute: async (input: CreateLessonFromPairsInput) => {
        const title = input?.title?.trim() || "New lesson";
        const ok = await guard(
          "import_lesson_from_external_source",
          `${title} — ${countOf(input?.sentences)} sentence(s) will load into /import for confirmation.`,
        );
        if (!ok) return { ok: false, error: WEBMCP_CANCELLED };
        // ADR 0163 dec.5: validate via the B1 external-tools path but never persist.
        // Capture the would-be lesson in an ephemeral store, then stage it as a draft.
        let captured: ReturnType<typeof ports.getStore> | null = null;
        let latestTitle = title;
        const ephemeral: ExternalToolsPorts = {
          ...ports,
          setStore: (updater) => { captured = updater(captured ?? ports.getStore()); },
        };
        const validated = createLessonFromPairs(input, ephemeral);
        if (!validated.ok) return validated;
        const lesson = captured!.lessons.find((l) => l.id === validated.lessonId) ?? captured!.lessons[captured!.lessons.length - 1];
        latestTitle = validated.title || lesson?.title || title;
        const warnings = [...(validated.warnings ?? [])];
        for (const pair of lesson?.pairs ?? []) {
          if (!(pair.vietnamese ?? "").trim()) warnings.push(`sentence ${((lesson!.pairs).indexOf(pair) + 1)}: missing translation`);
        }
        const result = draftStore.set({
          pairs: stripSessionUrls(lesson?.pairs ?? []) as never,
          warnings,
          source: {
            title: latestTitle,
            ...(lesson?.origin ? { origin: lesson.origin } : input?.origin ? { origin: input.origin } : {}),
            ...(lesson?.langPair ? { langPair: lesson.langPair } : {}),
            ...(lesson?.coverImageUrl ? { coverImageUrl: lesson.coverImageUrl } : (input as {coverImageUrl?:string})?.coverImageUrl ? { coverImageUrl: (input as {coverImageUrl?:string}).coverImageUrl } : {}),
            ...(lesson?.metadata ? { metadata: lesson.metadata } : (input as {metadata?:unknown})?.metadata ? { metadata: (input as {metadata?:unknown}).metadata } : {}),
            ...(lesson?.tags ? { tags: lesson.tags } : input?.tags ? { tags: input.tags } : {}),
          },
        });
        return draftReadyForConfirmation(result);
      },
    },
    {
      name: "enrich_lesson_translations",
      description:
        "Replaces the translation (and optional note) of selected sentences in an existing lesson. " +
        "sentenceNumber is 1-based. A styleHint is only guidance for you, the calling AI (e.g. 'keep it short and spoken'); " +
        "it is never stored — pass the desired language via translationLang instead. The user confirms before anything is saved.",
      annotations: ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          lessonId: { type: "string", description: "ID of the lesson to update." },
          translationLang: { type: "string", description: "Language the new translations are in; hint only, never stored." },
          updates: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                sentenceNumber: { type: "integer", minimum: 1, description: "1-based sentence number in the lesson." },
                translation: { type: "string", description: "New translation text; required, non-empty." },
                note: { type: "string", description: "Optional note stored on the sentence (max 240 characters)." },
              },
              required: ["sentenceNumber", "translation"],
            },
          },
        },
        required: ["lessonId", "updates"],
      },
      execute: async (input: EnrichLessonTranslationsInput) => {
        const title = lessonTitle(ports, input?.lessonId);
        const ok = await guard(
          "enrich_lesson_translations",
          `${title || "Lesson"} — translation of ${countOf(input?.updates)} sentence(s) will change.`,
        );
        return ok ? enrichLessonTranslations(ports, input) : { ok: false, error: WEBMCP_CANCELLED };
      },
    },
    {
      name: "resegment_lesson_sentences",
      description:
        "Replaces a lesson's sentences wholesale with a new, complete list (merge/split done by the calling AI), " +
        "optionally mapping each new sentence to its 1-based source sentence numbers to inherit clips/stats. " +
        "The previous sentences are kept as a one-level backup unless preserveOriginalBackup is false. " +
        "The user confirms before anything is saved.",
      annotations: ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          lessonId: { type: "string", description: "ID of the lesson to resegment." },
          sentences: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                translation: { type: "string" },
                startSec: { type: "number", minimum: 0, description: "Clip start in seconds; overrides inherited clip." },
                endSec: { type: "number", minimum: 0, description: "Clip end in seconds; overrides inherited clip." },
                fromSentenceNumbers: {
                  type: "array",
                  items: { type: "integer", minimum: 1 },
                  description: "1-based source sentence numbers this sentence came from.",
                },
              },
              required: ["text"],
            },
          },
          preserveOriginalBackup: {
            type: "boolean",
            description: "Save current sentences as the one-level backup first. Default true.",
          },
        },
        required: ["lessonId", "sentences"],
      },
      execute: async (input: ResegmentInput) => {
        const title = lessonTitle(ports, input?.lessonId);
        const ok = await guard(
          "resegment_lesson_sentences",
          `${title || "Lesson"} — ${countOf(input?.sentences)} new sentence(s) will replace the current list` +
            `${input?.preserveOriginalBackup === false ? "." : "; the current list is kept as backup."}`,
        );
        return ok ? resegmentLessonSentences(ports, input) : { ok: false, error: WEBMCP_CANCELLED };
      },
    },
    {
      name: "clean_repetitions_and_speech",
      description:
        "Records AI-proposed cleaned sentences (fillers, repeated words, stutters removed) for selected sentences " +
        "of an existing lesson. sentenceNumber is 1-based. aggressiveness ('light' | 'standard') is a hint for you, " +
        "the calling AI; the app never cleans text itself. The user confirms before anything is saved.",
      annotations: ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          lessonId: { type: "string", description: "ID of the lesson to clean." },
          aggressiveness: { type: "string", enum: ["light", "standard"], description: "Hint for the calling AI only." },
          keepRawTextInNote: {
            type: "boolean",
            description: "Keep the pre-clean original in the sentence note when it changes. Default true.",
          },
          cleanedSentences: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                sentenceNumber: { type: "integer", minimum: 1, description: "1-based sentence number in the lesson." },
                cleanedText: { type: "string", description: "Cleaned sentence text; required, non-empty." },
                translation: { type: "string" },
                removedPatterns: { type: "array", items: { type: "string" } },
              },
              required: ["sentenceNumber", "cleanedText"],
            },
          },
        },
        required: ["lessonId", "cleanedSentences"],
      },
      execute: async (input: CleanLessonRepetitionsInput) => {
        const title = lessonTitle(ports, input?.lessonId);
        const ok = await guard(
          "clean_repetitions_and_speech",
          `${title || "Lesson"} — ${countOf(input?.cleanedSentences)} sentence(s) will be cleaned.`,
        );
        return ok ? cleanLessonRepetitions(ports, input) : { ok: false, error: WEBMCP_CANCELLED };
      },
    },
    {
      name: "focus_lesson_sentence",
      description:
        "Reads one sentence of the current /import draft (ADR 0163 B4): text, translation, clip, speakingNotes and image cue for the given 0-based sentenceIndex. " +
        "Read-only — no confirmation needed and nothing is written. Returns a bounds error when sentenceIndex is outside 0..sentenceCount-1 or when no draft exists.",
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      inputSchema: {
        type: "object",
        properties: { sentenceIndex: { type: "integer", minimum: 0, description: "0-based index into the import draft sentences." } },
        required: ["sentenceIndex"],
      },
      execute: async (input: { sentenceIndex?: unknown }) => focusDraftSentence(draftStore, input?.sentenceIndex),
    },
    {
      name: "set_sentence_audio_trim",
      description:
        "Sets the audio trim (trimStartMs/trimEndMs) and optional status ('recorded'|'verified') of ONE sentence of the current /import draft (ADR 0163 B4). " +
        "Trimming a verified sentence without an explicit status resets it to 'recorded' (re-record semantics); other sentences are untouched. " +
        "The user confirms before anything changes; declining writes nothing.",
      annotations: ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          sentenceIndex: { type: "integer", minimum: 0, description: "0-based index into the import draft sentences." },
          trimStartMs: { type: "number", minimum: 0 },
          trimEndMs: { type: "number", minimum: 0 },
          status: { type: "string", enum: ["recorded", "verified"] },
        },
        required: ["sentenceIndex"],
      },
      execute: async (input: { sentenceIndex?: unknown; trimStartMs?: unknown; trimEndMs?: unknown; status?: unknown }) => {
        const focused = focusDraftSentence(draftStore, input?.sentenceIndex);
        const label = focused.ok ? `sentence ${input?.sentenceIndex}: "${focused.text.slice(0, 48)}"` : "sentence";
        const ok = await guard("set_sentence_audio_trim", `${label} — audio trim${input?.status ? ` / status ${input.status}` : ""} will change in the /import draft.`);
        if (!ok) return { ok: false, error: WEBMCP_CANCELLED };
        return setDraftSentenceAudioTrim(draftStore, input ?? {});
      },
    },
  ];
}

/** Feature-detects `document.modelContext`; registers all tools under one AbortSignal. */
export async function registerWebMcpTools(args: {
  modelContext: WebMcpModelContext | undefined | null;
  ports: ExternalToolsPorts;
  confirm: WebMcpConfirm;
  draftStore?: ImportDraftStore;
}): Promise<WebMcpRegistration> {
  const controller = new AbortController();
  if (!args.modelContext) return { supported: false, abort: () => controller.abort() };
  const tools = buildWebMcpTools(args.ports, args.confirm, args.draftStore ?? importDraftStore);
  await Promise.allSettled(
    tools.map((tool) => args.modelContext!.registerTool(tool, { signal: controller.signal })),
  );
  return { supported: true, abort: () => controller.abort() };
}

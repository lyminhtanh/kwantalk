import {
  DEFAULT_LANG_PAIR,
  LANGS,
  MAX_NOTE_CHARS,
  uniqueTitle,
  type LangPair,
  type LessonStore,
  type SentencePair,
  type LessonMetadata,
  type SentenceAudio,
  type SentenceToken,
} from "./lessons.ts";
import { stripFillersAndStutters } from "./refine-core.ts";

/** One sentence handed to the core by an outside caller (ADR 0137). Times are milliseconds. */
export type ExternalSentence = {
  text: string;
  translation?: string;
  clip?: { startMs: number; endMs: number };
  clipStartMs?: number;
  clipEndMs?: number;
  startMs?: number;
  endMs?: number;
  id?: string | number;
  /** 1-based/external ordering hint (e.g. Facebook Reel `index`); used as id when id absent. Duplicates/gaps warn, never fail. */
  index?: string | number;
  difficult?: boolean;
  note?: string;
  imageUrl?: string;
  visualRef?: string;
  highlightWords?: string[];
  targetHighlightWords?: string[];
  tokens?: SentenceToken[];
  speakingNotes?: string | SentencePair["speakingNotes"];
  audio?: SentenceAudio & { blobUrl?: string };
  english?: string;
  vietnamese?: string;
};

export type CreateLessonFromPairsInput = {
  title?: string;
  sentences: ExternalSentence[];
  langPair?: LangPair;
  tags?: string[];
  origin?: { url?: string; type?: string; name?: string };
  sourceName?: string;
  // Spec aliases mapped at edge (ADR 0163 dec.1)
  sourceUrl?: string;
  sourceType?: string;
  language?: string;
  targetLanguage?: string;
  coverImageUrl?: string;
  durationMs?: number;
  level?: string;
  topicTags?: string[];
  metadata?: LessonMetadata & { level?: string; url?: string; channelName?: string; publishDate?: string; publishedAt?: string; timingMode?: string; topic?: string; transcriptCoverageEndMs?: number };
};

/** Store access injected by the caller, so the core runs without React (ADR 0137). */
export type ExternalToolsPorts = {
  getStore: () => LessonStore;
  setStore: (updater: (current: LessonStore) => LessonStore) => void;
  makeId?: () => string;
  now?: () => string;
};

export type CreateLessonResult =
  | { ok: true; lessonId: string; sentenceCount: number; title: string; warnings?: string[] }
  | { ok: false; error: string; warnings?: string[] };

/** Safe image URL (ADR 0163 D7/Q10): https absolute or clean relative; strips javascript:, any data: (incl data:image), //host, ../ escapes, other schemes. */
export function sanitizeSafeUrl(raw: unknown, field: string, warnings: string[]): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || raw.trim() === "" || /[\s\x00-\x1f]/.test(raw)) { warnings.push(`stripped invalid URL in ${field}`); return undefined; }
  const v = raw.trim();
  if (/^https:\/\//i.test(v)) { try { new URL(v); return v; } catch { warnings.push(`stripped invalid URL in ${field}: ${v}`); return undefined; } }
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith("//")) { warnings.push(`stripped unsafe URL in ${field}: ${v}`); return undefined; }
  // relative: no leading //, no ../ escape segments, no backslash scheme tricks
  const path = v.split(/[?#]/)[0];
  if (path.split("/").some((s) => s === "..")) { warnings.push(`stripped unsafe relative URL in ${field}: ${v}`); return undefined; }
  return v;
}
export const isSafeImageUrl = (v: string): boolean => sanitizeSafeUrl(v, "url", []) !== undefined;

const LEVELS = new Set(["beginner", "intermediate", "advanced"]);


const LANG_CODES = new Set<string>(LANGS.map((lang) => lang.code));


/**
 * Creates a lesson from externally supplied sentences (ADR 0137, PO-W1).
 * Validates the whole input first: on any error nothing is written.
 * AI normalisation happens outside; this core only records the result.
 */
export function createLessonFromPairs(input: CreateLessonFromPairsInput, ports: ExternalToolsPorts): CreateLessonResult {
  const makeId = ports.makeId ?? (() => crypto.randomUUID());
  const now = ports.now ?? (() => new Date().toISOString());
  const warnings: string[] = [];
  const fail = (error: string): CreateLessonResult => ({ ok: false, error, ...(warnings.length?{warnings}:{}) });

  if (!input || !Array.isArray(input.sentences) || input.sentences.length === 0) return fail("sentences must be a non-empty list");
  if (input.title !== undefined && typeof input.title !== "string") return fail("title must be a string");
  // Spec aliases -> real fields (dec.1)
  const rawIn = input as unknown as { language?: unknown; targetLanguage?: unknown };
  if (input.langPair === undefined && (rawIn.language || rawIn.targetLanguage)) {
    const practice = rawIn.language, meaning = rawIn.targetLanguage;
    if (typeof practice==="string" && typeof meaning==="string" && LANG_CODES.has(practice) && LANG_CODES.has(meaning) && practice!==meaning) input = {...input, langPair:{practice: practice as LangPair["practice"], meaning: meaning as LangPair["meaning"]}};
    else warnings.push("dropped invalid language/targetLanguage");
  }
  if (input.origin === undefined && (input.sourceUrl!==undefined || input.sourceType!==undefined || input.sourceName!==undefined)) {
    input = {...input, origin:{...(input.sourceUrl!==undefined?{url:input.sourceUrl}:{}), ...(input.sourceType!==undefined?{type:input.sourceType}:{}), ...(input.sourceName!==undefined?{name:input.sourceName}:{})}};
  }
  for (const [i,sentence] of input.sentences.entries()) {
    const text = sentence?.text ?? sentence.english;
    if (!sentence || typeof text !== "string" || text.trim() === "") return fail("every sentence needs non-empty text");
    const tr = sentence.translation ?? sentence.vietnamese;
    if (tr !== undefined && typeof tr !== "string") return fail("translation must be a string");
    if (sentence.id !== undefined && !((typeof sentence.id === "string" && sentence.id !== "") || (typeof sentence.id === "number" && Number.isFinite(sentence.id)))) return fail("sentence id must be a non-empty string or finite number");
    if (sentence.index !== undefined && !((typeof sentence.index === "string" && sentence.index !== "") || (typeof sentence.index === "number" && Number.isFinite(sentence.index)))) warnings.push(`sentence ${i+1}: ignored invalid index`);
    if (sentence.difficult !== undefined && typeof sentence.difficult !== "boolean") return fail("difficult must be a boolean");
    void i;
  }
  const pairIds = input.sentences.map((s)=>s.id).filter((id): id is string|number => id !== undefined).map(String);
  if (new Set(pairIds).size !== pairIds.length) return fail("duplicate sentence id");
  // index hint: duplicates/gaps warn once each kind, never fail (dup hint is dropped in favour of a generated id below)
  {
    const idxVals = input.sentences.map((s)=>s.index).filter((v): v is string|number => v !== undefined && ((typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v !== ""))).map(String);
    if (new Set(idxVals).size !== idxVals.length) warnings.push("duplicate sentence index: repeated index ignored, generated id used");
    const nums = idxVals.filter((v)=>/^\d+$/.test(v)).map(Number);
    if (nums.length) { const seenNums=new Set(nums); const missing:number[]=[]; for(let n=Math.min(...nums); n<=Math.max(...nums); n++) if(!seenNums.has(n)) missing.push(n); if(missing.length) warnings.push(`sentence index gap: missing ${missing.join(", ")}`); }
  }

  let langPair: LangPair | undefined;
  if (input.langPair !== undefined) {
    const { practice, meaning } = input.langPair;
    if (!LANG_CODES.has(practice) || !LANG_CODES.has(meaning) || practice === meaning) return fail("langPair must name two different known languages");
    langPair = { practice, meaning };
  }
  if (input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.some((t)=>typeof t!=="string"))) return fail("tags must be strings");
  if (input.sourceName!==undefined && typeof input.sourceName!=="string") warnings.push("dropped invalid sourceName");
  let origin: CreateLessonFromPairsInput["origin"];
  if (input.origin !== undefined) {
    const { url, type, name } = input.origin;
    if ((url !== undefined && typeof url !== "string") || (type !== undefined && typeof type !== "string") || (name !== undefined && typeof name !== "string")) return fail("origin url/type/name must be strings");
    origin = { ...(url !== undefined ? { url } : {}), ...(type !== undefined ? { type } : {}), ...(name !== undefined ? { name } : {}) };
  }
  // duration for clamp
  const durationMs = (typeof input.durationMs==="number" && Number.isFinite(input.durationMs) && input.durationMs>=0) ? input.durationMs : (typeof (input.metadata as { durationMs?: unknown } | undefined)?.durationMs==="number" ? (input.metadata as { durationMs?: number }).durationMs : undefined);
  if (input.durationMs!==undefined && durationMs===undefined) warnings.push("dropped invalid durationMs");
  const timingModeRaw = (input.metadata as { timingMode?: unknown } | undefined)?.timingMode;
  const coverageRaw = (input.metadata as { transcriptCoverageEndMs?: unknown } | undefined)?.transcriptCoverageEndMs;
  const transcriptCoverageEndMs = (typeof coverageRaw==="number" && Number.isFinite(coverageRaw) && coverageRaw>=0) ? coverageRaw : undefined;
  if (coverageRaw!==undefined && transcriptCoverageEndMs===undefined) warnings.push("dropped invalid metadata.transcriptCoverageEndMs");
  const estimatedTiming = typeof timingModeRaw === "string" && /estimat/i.test(timingModeRaw);

  const current = ports.getStore();
  const lessonId = makeId();
  if (current.lessons.some((l)=>l.id===lessonId)) return fail("lesson id already exists");

  const usedIds = new Set<string>();
  const pairs: SentencePair[] = input.sentences.map((sentence, idx) => {
    const text = (sentence.text ?? sentence.english).trim();
    const tr = (sentence.translation ?? sentence.vietnamese ?? "").trim();
    // clip from clip{} or clipStartMs/clipEndMs aliases; out-of-range dropped+warn (B1), end>duration warn+clamp
    let clipRaw: { startMs: number | undefined; endMs: number | undefined } | undefined = sentence.clip ? {startMs: sentence.clip.startMs, endMs: sentence.clip.endMs} : undefined;
    if (!sentence.clip && (sentence.clipStartMs!==undefined || sentence.clipEndMs!==undefined || sentence.startMs!==undefined || sentence.endMs!==undefined)) clipRaw = {startMs: sentence.clipStartMs ?? sentence.startMs, endMs: sentence.clipEndMs ?? sentence.endMs};
    let clip: SentencePair["clip"];
    if (clipRaw !== undefined) {
      if (typeof clipRaw!=="object" || clipRaw===null || !Number.isFinite(clipRaw.startMs) || !Number.isFinite(clipRaw.endMs) || (clipRaw.startMs as number)<0 || (clipRaw.endMs as number)<(clipRaw.startMs as number)) warnings.push(`sentence ${idx+1}: dropped out-of-range clip`);
      else {
        const startMsV = clipRaw.startMs as number;
        let endMs = clipRaw.endMs as number;
        const dur = durationMs ?? (typeof sentence.audio?.durationMs==="number"? sentence.audio.durationMs: undefined);
        if (dur!==undefined && endMs>dur) { warnings.push(`sentence ${idx+1}: clamped clip endMs ${endMs} to durationMs ${dur}`); endMs=dur; if (endMs<startMsV) { warnings.push(`sentence ${idx+1}: dropped clip after clamp`); } else clip={startMs:startMsV,endMs}; }
        else clip={startMs:startMsV,endMs};
      }
    }
    const imageUrl = sanitizeSafeUrl(sentence.imageUrl, `sentence ${idx+1} imageUrl`, warnings);
    let visualRefFinal: string|undefined;
    if (sentence.visualRef!==undefined) {
      if (typeof sentence.visualRef!=="string") warnings.push(`sentence ${idx+1}: stripped non-string visualRef`);
      else if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(sentence.visualRef.trim()) || sentence.visualRef.trim().split("/").includes("..")) warnings.push(`sentence ${idx+1}: stripped unsafe visualRef`);
      else visualRefFinal = sentence.visualRef.trim()||undefined;
      // if it looked like URL and safe, sanitize already would warn duplicate; acceptable: sanitizeSafeUrl above may have warned for labels with spaces - avoid double: labels are fine.
    }
    let highlightWords: string[]|undefined;
    if (sentence.highlightWords!==undefined) {
      if (!Array.isArray(sentence.highlightWords)) warnings.push(`sentence ${idx+1}: dropped highlightWords`);
      else { highlightWords = sentence.highlightWords.filter((w: unknown)=>typeof w==="string"); if (highlightWords.length!==sentence.highlightWords.length) warnings.push(`sentence ${idx+1}: filtered non-string highlightWords`); if(!highlightWords.length) highlightWords=undefined; }
    }
    let targetHighlightWords: string[]|undefined;
    if (sentence.targetHighlightWords!==undefined) {
      if (!Array.isArray(sentence.targetHighlightWords)) warnings.push(`sentence ${idx+1}: dropped targetHighlightWords`);
      else { targetHighlightWords = sentence.targetHighlightWords.filter((w: unknown)=>typeof w==="string"); if (targetHighlightWords.length!==sentence.targetHighlightWords.length) warnings.push(`sentence ${idx+1}: filtered non-string targetHighlightWords`); if(!targetHighlightWords.length) targetHighlightWords=undefined; }
    }
    let tokens: SentenceToken[]|undefined;
    if (sentence.tokens!==undefined) {
      if (!Array.isArray(sentence.tokens)) warnings.push(`sentence ${idx+1}: dropped tokens`);
      else {
        tokens = [];
        for (const t of sentence.tokens) {
          if (!t||typeof t.text!=="string"||!Number.isInteger(t.startChar)||!Number.isInteger(t.endChar)||t.startChar<0||t.endChar<t.startChar||t.endChar>text.length) { warnings.push(`sentence ${idx+1}: dropped invalid token`); continue; }
          tokens.push({text:t.text,startChar:t.startChar,endChar:t.endChar,...(Number.isFinite(t.startMs)?{startMs:t.startMs}:{}),...(Number.isFinite(t.endMs)?{endMs:t.endMs}:{}),...(typeof t.highlight==="boolean"?{highlight:t.highlight}:{}),...(typeof t.note==="string"?{note:t.note}:{})});
          if (t.startMs!==undefined&&!Number.isFinite(t.startMs)||t.endMs!==undefined&&!Number.isFinite(t.endMs)) warnings.push(`sentence ${idx+1}: dropped token timing`);
        }
        if(!tokens.length) tokens=undefined;
      }
    }
    let speakingNotes: SentencePair["speakingNotes"];
    if (sentence.speakingNotes!==undefined) {
      const sn = sentence.speakingNotes;
      if (typeof sn === "string") { if (sn.trim()) speakingNotes={focus:sn}; else warnings.push(`sentence ${idx+1}: dropped empty speakingNotes`); }
      else if (!sn||typeof sn!=="object") warnings.push(`sentence ${idx+1}: dropped speakingNotes`);
      else speakingNotes={...(typeof sn.focus==="string"?{focus:sn.focus}:{}),...(typeof sn.ipaHint==="string"?{ipaHint:sn.ipaHint}:{}),...(Array.isArray(sn.stressCues)?{stressCues:sn.stressCues.filter((x: unknown)=>typeof x==="string")}:{})};
    }
    let audio: SentenceAudio|undefined;
    if (sentence.audio!==undefined) {
      const a = sentence.audio as (SentenceAudio & { blobUrl?: string }) | undefined;
      if (!a||typeof a!=="object") warnings.push(`sentence ${idx+1}: dropped audio`);
      else {
        if (a.blobUrl!==undefined) warnings.push(`sentence ${idx+1}: stripped audio.blobUrl (session-only)`);
        audio={...(a.status==="pending"||a.status==="recorded"||a.status==="verified"?{status:a.status}:{}),...(typeof a.durationMs==="number"&&Number.isFinite(a.durationMs)&&a.durationMs>=0?{durationMs:a.durationMs}:{}),...(typeof a.trimStartMs==="number"&&Number.isFinite(a.trimStartMs)?{trimStartMs:a.trimStartMs}:{}),...(typeof a.trimEndMs==="number"&&Number.isFinite(a.trimEndMs)?{trimEndMs: durationMs!==undefined&&a.trimEndMs>durationMs? (()=>{warnings.push(`sentence ${idx+1}: clamped audio trimEndMs`); return durationMs;})() : a.trimEndMs}:{}),...(typeof a.recordedAt==="string"?{recordedAt:a.recordedAt}:{})};
        if (a.status!==undefined&&!(a.status==="pending"||a.status==="recorded"||a.status==="verified")) warnings.push(`sentence ${idx+1}: dropped audio.status`);
        if(!Object.keys(audio).length) audio=undefined;
      }
    }
    let resolvedId: string;
    if (sentence.id !== undefined) resolvedId = String(sentence.id);
    else if (sentence.index !== undefined && ((typeof sentence.index === "number" && Number.isFinite(sentence.index)) || (typeof sentence.index === "string" && sentence.index !== "")) && !usedIds.has(String(sentence.index))) resolvedId = String(sentence.index);
    else resolvedId = makeId();
    usedIds.add(resolvedId);
    return {
      id: resolvedId,
      english: text, vietnamese: tr, difficult: sentence.difficult ?? false,
      ...(clip?{clip}:{}),
      ...(typeof sentence.note==="string"?{note:sentence.note.slice(0,MAX_NOTE_CHARS)}:{}),
      ...(imageUrl?{imageUrl}:{}),
      ...(visualRefFinal?{visualRef:visualRefFinal}:{}),
      ...(highlightWords?{highlightWords}:{}),
      ...(targetHighlightWords?{targetHighlightWords}:{}),
      ...(tokens?{tokens}:{}),
      ...(speakingNotes&&Object.keys(speakingNotes).length?{speakingNotes}:{}),
      ...(audio?{audio}:{}),
    } as SentencePair;
  });
  if (new Set(pairs.map((p)=>p.id)).size !== pairs.length) return fail("duplicate sentence id");
  if (transcriptCoverageEndMs!==undefined) { const beyond = pairs.filter((p)=>p.clip && p.clip.endMs>transcriptCoverageEndMs).length; if (beyond) warnings.push(`${beyond} sentence clip(s) extend beyond transcriptCoverageEndMs ${transcriptCoverageEndMs}ms — their transcript may not cover that range; check before trusting the clip`); }
  for (let i=0;i<pairs.length;i++) { const c=pairs[i].clip; if (!c) continue; const durMs=c.endMs-c.startMs; if (durMs>30000) warnings.push(estimatedTiming ? `sentence ${i+1} (${pairs[i].id}): estimated clip (${Math.round(durMs/1000)}s, >30s) — timingMode is estimated, not real boundaries` : `sentence ${i+1} (${pairs[i].id}): clip dài bất thường (${Math.round(durMs/1000)}s, >30s)`); if (i+1<pairs.length && pairs[i+1].clip && pairs[i+1].clip!.startMs < c.endMs) warnings.push(`sentence ${i+1} (${pairs[i].id}) clip overlaps sentence ${i+2} (${pairs[i+1].id}) by ${c.endMs-pairs[i+1].clip!.startMs}ms`); }

  // Lesson-level rich fields
  const coverImageUrl = sanitizeSafeUrl(input.coverImageUrl, "coverImageUrl", warnings);
  let metadata: LessonMetadata|undefined;
  {
    const m: LessonMetadata & { level?: string } = input.metadata ?? {};
    const levelRaw = m.level ?? input.level;
    let level: LessonMetadata["level"];
    if (levelRaw!==undefined) { if (LEVELS.has(levelRaw)) level=levelRaw as LessonMetadata["level"]; else warnings.push(`dropped invalid level: ${String(levelRaw)}`); }
    let topicTags: string[]|undefined;
    const ttRaw = m.topicTags ?? input.topicTags;
    if (ttRaw!==undefined) {
      if (!Array.isArray(ttRaw)) warnings.push("dropped topicTags");
      else { topicTags=ttRaw.filter((x: unknown)=>typeof x==="string"); if(topicTags.length!==ttRaw.length) warnings.push("filtered non-string topicTags"); }
    }
    const topicRaw = (m as {topic?:unknown}).topic;
    if (topicRaw!==undefined) {
      if (typeof topicRaw!=="string" || !topicRaw.trim()) warnings.push("dropped invalid metadata.topic");
      else if (!topicTags?.length) topicTags=[topicRaw.trim()];
      else warnings.push("metadata.topic ignored in favour of metadata.topicTags");
    }
    const thumb = sanitizeSafeUrl(m.thumbnailUrl, "metadata.thumbnailUrl", warnings);
    const rawChannel = (m as {channelOrAuthor?:unknown}).channelOrAuthor;
    const rawChannelName = (m as {channelName?:unknown}).channelName;
    let channelOrAuthor: string|undefined;
    if (rawChannel!==undefined) { if (typeof rawChannel==="string" && rawChannel.trim()) channelOrAuthor=rawChannel.trim(); else warnings.push("dropped invalid metadata.channelOrAuthor"); }
    if (rawChannelName!==undefined) {
      if (typeof rawChannelName==="string" && rawChannelName.trim()) {
        if (!channelOrAuthor) channelOrAuthor=rawChannelName.trim();
        else if (channelOrAuthor!==rawChannelName.trim()) warnings.push("metadata.channelName ignored in favour of metadata.channelOrAuthor");
      } else warnings.push("dropped invalid metadata.channelName");
    }
    // metadata.url -> origin.url only when no explicit origin/sourceUrl; http upgraded to https with warning (never silent-drop)
    const rawMetaUrl = (m as {url?:unknown}).url;
    if (rawMetaUrl!==undefined) {
      if (typeof rawMetaUrl!=="string" || !rawMetaUrl.trim()) warnings.push("dropped invalid metadata.url");
      else if (!origin?.url) {
        let u=rawMetaUrl.trim();
        if (/^http:\/\//i.test(u)) { u=u.replace(/^http:\/\//i,"https://"); warnings.push("metadata.url upgraded http->https for origin.url"); }
        origin={...(origin??{}), url:u};
      } else if (origin.url!==rawMetaUrl.trim()) warnings.push("metadata.url ignored in favour of origin.url/sourceUrl");
    }
    const rawPublish = (m as {publishDate?:unknown}).publishDate ?? (m as {publishedAt?:unknown}).publishedAt;
    let publishedAt: string|undefined;
    if (rawPublish!==undefined) { if (typeof rawPublish==="string" && rawPublish.trim()) publishedAt=rawPublish.trim(); else warnings.push("dropped invalid metadata.publishDate"); }
    let timingMode: string|undefined;
    if (timingModeRaw!==undefined) { if (typeof timingModeRaw==="string" && timingModeRaw.trim()) timingMode=timingModeRaw.trim(); else warnings.push("dropped invalid metadata.timingMode"); }
    // provenance: top-level sourceName wins for origin.name, else channelOrAuthor; never silent-drop either valid value
    const originName = (typeof input.sourceName==="string" && input.sourceName.trim()) ? input.sourceName.trim() : channelOrAuthor;
    if (originName && (!origin || origin.name===undefined)) origin = {...(origin??{}), ...(originName?{name:originName}:{})};
    const rg = m.recordingGuide;
    metadata = {
      ...(thumb?{thumbnailUrl:thumb}:{}),
      ...(durationMs!==undefined?{durationMs}:{}),
      ...(level?{level}:{}),
      ...(topicTags?.length?{topicTags}:{}),
      ...(channelOrAuthor?{channelOrAuthor}:{}),
      ...(publishedAt?{publishedAt}:{}),
      ...(timingMode?{timingMode}:{}),
      ...(rg&&typeof rg==="object"?{recordingGuide:{...(rg.mode==="tab-audio"?{mode:"tab-audio" as const}:{}),...(typeof rg.autoAdvance==="boolean"?{autoAdvance:rg.autoAdvance}:{}),...(typeof rg.loopSentence==="boolean"?{loopSentence:rg.loopSentence}:{})}}:{}),
    };
    if (metadata.recordingGuide && !Object.keys(metadata.recordingGuide).length) delete metadata.recordingGuide;
    if (!Object.keys(metadata).length) metadata=undefined;
  }

  const title = uniqueTitle(input.title?.trim() || pairs[0].english.slice(0,48), current.lessons.map((l)=>l.title));
  ports.setStore((store)=>({...store, lessons:[...store.lessons, {
    id: lessonId, title, createdAt: now(), pairs, currentIndex:0, completed:false,
    langPair: langPair ?? DEFAULT_LANG_PAIR,
    ...(input.tags?{tags:[...input.tags]}:{}),
    ...(origin?{origin}:{}),
    ...(coverImageUrl?{coverImageUrl}:{}),
    ...(metadata?{metadata}:{}),
  }]}));
  return { ok:true, lessonId, sentenceCount:pairs.length, title, ...(warnings.length?{warnings}:{}) };
}

// --- Resegment (ADR 0145, PO-W3 đợt 2). Speaker is PARKED: SentencePair has no speaker. ---

export type ResegmentSentence = {
  text: string;
  translation?: string;
  /** Seconds; converted to clip ms. Explicit times win over inherited source clips. */
  startSec?: number;
  endSec?: number;
  /** 1-based source sentence numbers this new sentence was merged/split from. */
  fromSentenceNumbers?: number[];
};

export type ResegmentInput = {
  lessonId: string;
  sentences: ResegmentSentence[];
  /** Save the current pairs as the one-level backup before overwriting. Default true. */
  preserveOriginalBackup?: boolean;
};

export type ResegmentResult =
  | { ok: true; lessonId: string; sentenceCount: number }
  | { ok: false; error: string };

const MAX_RESEGMENT_SENTENCES = 2000;
const MAX_SENTENCE_CHARS = 10000;
const MAX_TRANSLATION_CHARS = 10000;

function secToMs(sec: number): number {
  return Math.round(sec * 1000);
}

/**
 * Replaces a lesson's sentences wholesale (ADR 0145). The whole new list is
 * validated before any write, so a bad input leaves the store untouched.
 * When `preserveOriginalBackup` (default), the current pairs are saved to
 * the one-level `backupPairs` (overwriting any prior backup) with `backupAt`.
 * Clip/stats inheritance from `fromSentenceNumbers`: a new sentence keeps the
 * span of contiguous source clips when every source has a clip; stats come
 * from the first listed source. Explicit startSec/endSec override inherited clips.
 */
export function resegmentLessonSentences(ports: ExternalToolsPorts, input: ResegmentInput): ResegmentResult {
  const makeId = ports.makeId ?? (() => crypto.randomUUID());
  const now = ports.now ?? (() => new Date().toISOString());
  const fail = (error: string): ResegmentResult => ({ ok: false, error });

  if (!input || typeof input.lessonId !== "string" || input.lessonId === "") return fail("lessonId must be a non-empty string");
  if (!Array.isArray(input.sentences) || input.sentences.length === 0) return fail("sentences must be a non-empty list");
  if (input.sentences.length > MAX_RESEGMENT_SENTENCES) return fail(`too many sentences (max ${MAX_RESEGMENT_SENTENCES})`);
  if (input.preserveOriginalBackup !== undefined && typeof input.preserveOriginalBackup !== "boolean") {
    return fail("preserveOriginalBackup must be a boolean");
  }

  const lesson = ports.getStore().lessons.find((item) => item.id === input.lessonId);
  if (!lesson) return fail("lesson not found");

  const sources = lesson.pairs;
  const newPairs: SentencePair[] = [];

  for (const sentence of input.sentences) {
    if (!sentence || typeof sentence.text !== "string" || sentence.text.trim() === "") {
      return fail("every sentence needs non-empty text");
    }
    if (sentence.text.trim().length > MAX_SENTENCE_CHARS) return fail(`sentence text exceeds ${MAX_SENTENCE_CHARS} characters`);
    if (sentence.translation !== undefined && typeof sentence.translation !== "string") return fail("translation must be a string");
    if ((sentence.translation ?? "").trim().length > MAX_TRANSLATION_CHARS) return fail(`translation exceeds ${MAX_TRANSLATION_CHARS} characters`);
    for (const key of ["startSec", "endSec"] as const) {
      const value = sentence[key];
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) return fail(`${key} must be a finite number >= 0`);
    }
    if (sentence.startSec !== undefined && sentence.endSec !== undefined && sentence.endSec < sentence.startSec) {
      return fail("endSec must be >= startSec");
    }

    let sourcePairs: SentencePair[] = [];
    if (sentence.fromSentenceNumbers !== undefined) {
      const nums = sentence.fromSentenceNumbers;
      if (!Array.isArray(nums) || nums.length === 0 || nums.some((n) => !Number.isInteger(n) || n < 1 || n > sources.length)) {
        return fail("fromSentenceNumbers must be 1-based numbers within the lesson");
      }
      if (new Set(nums).size !== nums.length) return fail("duplicate fromSentenceNumbers");
      sourcePairs = nums.map((n) => sources[n - 1]);
    }

    // Clip: explicit seconds first, inherited span second.
    let clip: { startMs: number; endMs: number } | undefined;
    if (sentence.startSec !== undefined || sentence.endSec !== undefined) {
      const startMs = sentence.startSec !== undefined ? secToMs(sentence.startSec) : sourcePairs[0]?.clip?.startMs;
      const endMs = sentence.endSec !== undefined ? secToMs(sentence.endSec) : sourcePairs[sourcePairs.length - 1]?.clip?.endMs;
      if (startMs === undefined || endMs === undefined) return fail("startSec/endSec need an inherited clip bound for the missing end");
      if (endMs < startMs) return fail("endSec must be >= startSec");
      clip = { startMs, endMs };
    } else if (
      sourcePairs.length > 0 &&
      sourcePairs.every((pair) => pair.clip) &&
      sentence.fromSentenceNumbers!.every((n, i, arr) => i === 0 || n === arr[i - 1] + 1)
    ) {
      clip = {
        startMs: sourcePairs[0].clip!.startMs,
        endMs: sourcePairs[sourcePairs.length - 1].clip!.endMs,
      };
    }

    const first = sourcePairs[0];
    newPairs.push({
      id: makeId(),
      english: sentence.text.trim(),
      vietnamese: (sentence.translation ?? "").trim(),
      difficult: false,
      ...(clip ? { clip } : {}),
      ...(first?.stats ? { stats: { ...first.stats } } : {}),
    });
  }
  if (new Set(newPairs.map((pair) => pair.id)).size !== newPairs.length) return fail("duplicate sentence id");

  const preserve = input.preserveOriginalBackup ?? true;
  const backupAt = preserve ? now() : undefined;
  const previousPairs = sources;

  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== input.lessonId
        ? item
        : {
            ...item,
            pairs: newPairs,
            currentIndex: Math.min(Math.max(0, item.currentIndex), newPairs.length - 1),
            completed: false,
            ...(preserve
              ? { backupPairs: previousPairs.map((pair) => ({ ...pair })), backupAt }
              : {}),
          },
    ),
  }));
  return { ok: true, lessonId: input.lessonId, sentenceCount: newPairs.length };
}

/**
 * Swaps the current pairs with the one-level backup (ADR 0145): restoring
 * again returns to the pre-restore pairs. Not registered as WebMCP in đợt 2.
 */
export function restoreLessonBackup(ports: ExternalToolsPorts, lessonId: string): ResegmentResult {
  const fail = (error: string): ResegmentResult => ({ ok: false, error });
  if (typeof lessonId !== "string" || lessonId === "") return fail("lessonId must be a non-empty string");
  const lesson = ports.getStore().lessons.find((item) => item.id === lessonId);
  if (!lesson) return fail("lesson not found");
  if (!lesson.backupPairs || lesson.backupPairs.length === 0) return fail("no backup to restore");

  const currentPairs = lesson.pairs;
  const restored = lesson.backupPairs;
  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== lessonId
        ? item
        : {
            ...item,
            pairs: restored,
            backupPairs: currentPairs,
            currentIndex: Math.min(Math.max(0, item.currentIndex), restored.length - 1),
            completed: false,
          },
    ),
  }));
  return { ok: true, lessonId, sentenceCount: restored.length };
}

// --- Enrich translations (ADR 0146, PO-W2 đợt 3). ---

export type EnrichUpdate = {
  /** 1-based sentence number in the lesson; mapped to pair.id in the core. */
  sentenceNumber: number;
  /** New translation text; required, non-empty. */
  translation: string;
  /** Optional note stored on the pair; max MAX_NOTE_CHARS (240) characters. */
  note?: string;
};

export type EnrichLessonTranslationsInput = {
  lessonId: string;
  /** Hint for the calling AI only (which language to translate into); never stored. */
  translationLang?: string;
  updates: EnrichUpdate[];
};

export type EnrichLessonTranslationsResult =
  | { ok: true; lessonId: string; sentenceCount: number }
  | { ok: false; error: string };

/**
 * Replaces the translation (and optional note) of selected sentences (ADR 0146, PO-W2).
 * `sentenceNumber` is 1-based and is mapped to the pair's internal id here in the core.
 * Only `vietnamese` (plus `note` when given) of the targeted pairs changes; id, english,
 * clip, stats and every other field are preserved. The whole update list is validated
 * before any write, so an invalid update writes nothing (no partial writes).
 * `styleHint` is deliberately NOT in this stored schema: it is only wording for the
 * calling AI, to be described in the WebMCP adapter's tool description in đợt 5.
 */
export function enrichLessonTranslations(ports: ExternalToolsPorts, input: EnrichLessonTranslationsInput): EnrichLessonTranslationsResult {
  const fail = (error: string): EnrichLessonTranslationsResult => ({ ok: false, error });

  if (!input || typeof input.lessonId !== "string" || input.lessonId === "") return fail("lessonId must be a non-empty string");
  if (input.translationLang !== undefined && typeof input.translationLang !== "string") return fail("translationLang must be a string");
  if (!Array.isArray(input.updates) || input.updates.length === 0) return fail("updates must be a non-empty list");

  const lesson = ports.getStore().lessons.find((item) => item.id === input.lessonId);
  if (!lesson) return fail("lesson not found");

  const seen = new Set<number>();
  for (const update of input.updates) {
    if (!update || !Number.isInteger(update.sentenceNumber) || update.sentenceNumber < 1 || update.sentenceNumber > lesson.pairs.length) {
      return fail("sentenceNumber must be a 1-based number within the lesson");
    }
    if (seen.has(update.sentenceNumber)) return fail("duplicate sentenceNumber");
    seen.add(update.sentenceNumber);
    if (typeof update.translation !== "string" || update.translation.trim() === "") {
      return fail("every update needs non-empty translation");
    }
    if (update.translation.trim().length > MAX_TRANSLATION_CHARS) return fail(`translation exceeds ${MAX_TRANSLATION_CHARS} characters`);
    if (update.note !== undefined && (typeof update.note !== "string" || update.note.length > MAX_NOTE_CHARS)) {
      return fail(`note must be a string of at most ${MAX_NOTE_CHARS} characters`);
    }
  }

  // Map each 1-based sentenceNumber to the pair's internal id inside the core.
  const updateByPairId = new Map<string, EnrichUpdate>();
  for (const update of input.updates) updateByPairId.set(lesson.pairs[update.sentenceNumber - 1].id, update);

  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== input.lessonId
        ? item
        : {
            ...item,
            pairs: item.pairs.map((pair) => {
              const update = updateByPairId.get(pair.id);
              if (!update) return pair;
              return {
                ...pair,
                vietnamese: update.translation.trim(),
                ...(update.note !== undefined ? { note: update.note.trim() } : {}),
              };
            }),
          },
    ),
  }));
  return { ok: true, lessonId: input.lessonId, sentenceCount: lesson.pairs.length };
}

// --- Clean repetitions / speech (ADR 0147, PO-W4 đợt 4). ---

export type CleanSentence = {
  /** 1-based sentence number in the lesson; mapped to pair.id in the core. */
  sentenceNumber: number;
  /** AI-proposed cleaned text; required, non-empty. The core never cleans text itself. */
  cleanedText: string;
  translation?: string;
  /** Pattern names the AI reports removed; stored in the note only if they fit, no new field. */
  removedPatterns?: string[];
};

export type CleanLessonRepetitionsInput = {
  lessonId: string;
  /** Passed through for the future AI adapter only; the core does not clean by it. */
  aggressiveness?: "light" | "standard";
  /** Keep the pre-clean original in the pair's note when a sentence actually changes. Default true. */
  keepRawTextInNote?: boolean;
  cleanedSentences: CleanSentence[];
};

export type CleanLessonRepetitionsResult =
  | { ok: true; lessonId: string; sentenceCount: number }
  | { ok: false; error: string };

/** Crude length sanity bounds for an AI proposal, relative to the existing filler stripper. */
const MAX_CLEAN_GROWTH_RATIO = 1.5;
const MAX_CLEAN_GROWTH_SLACK = 20;
const MIN_CLEAN_KEEP_RATIO = 0.5;

function buildCleanNote(pair: SentencePair, cleaned: string, update: CleanSentence): string | undefined {
  if (cleaned === pair.english.trim()) return pair.note;
  const patterns = (update.removedPatterns ?? []).filter((p) => p.trim() !== "");
  const withPatterns = patterns.length > 0 ? `Raw: ${pair.english.trim()} | removed: ${patterns.join(", ")}` : `Raw: ${pair.english.trim()}`;
  const candidate = withPatterns.length <= MAX_NOTE_CHARS ? withPatterns : `Raw: ${pair.english.trim()}`;
  const truncated = candidate.slice(0, MAX_NOTE_CHARS);
  // Preserve a prior note only if it still fits alongside the raw text.
  if (pair.note) {
    const combined = `${truncated} | ${pair.note}`;
    return combined.length <= MAX_NOTE_CHARS ? combined : truncated;
  }
  return truncated;
}

/**
 * Records AI-proposed cleaned sentences (ADR 0147, PO-W4). `aggressiveness` is
 * only a pass-through hint for the future AI adapter: this core never runs a
 * model or cleans text by regex — it only writes the proposal (after a crude
 * length sanity check against `stripFillersAndStutters`, the existing local
 * filler stripper). Only `english` (plus `vietnamese` when a translation is
 * given) of targeted pairs changes; id, clip, stats and unlisted sentences
 * are untouched. When `keepRawTextInNote` (default) and the text really
 * changes, the original is kept in `note`, truncated to MAX_NOTE_CHARS
 * (240) — the limit is NOT raised; `removedPatterns` rides in the note only
 * when it fits whole, otherwise it is dropped. The whole list is validated
 * before any write, so a bad entry writes nothing.
 */
export function cleanLessonRepetitions(ports: ExternalToolsPorts, input: CleanLessonRepetitionsInput): CleanLessonRepetitionsResult {
  const fail = (error: string): CleanLessonRepetitionsResult => ({ ok: false, error });

  if (!input || typeof input.lessonId !== "string" || input.lessonId === "") return fail("lessonId must be a non-empty string");
  if (input.aggressiveness !== undefined && input.aggressiveness !== "light" && input.aggressiveness !== "standard") {
    return fail("aggressiveness must be 'light' or 'standard'");
  }
  if (input.keepRawTextInNote !== undefined && typeof input.keepRawTextInNote !== "boolean") return fail("keepRawTextInNote must be a boolean");
  if (!Array.isArray(input.cleanedSentences) || input.cleanedSentences.length === 0) return fail("cleanedSentences must be a non-empty list");

  const lesson = ports.getStore().lessons.find((item) => item.id === input.lessonId);
  if (!lesson) return fail("lesson not found");

  const seen = new Set<number>();
  for (const update of input.cleanedSentences) {
    if (!update || !Number.isInteger(update.sentenceNumber) || update.sentenceNumber < 1 || update.sentenceNumber > lesson.pairs.length) {
      return fail("sentenceNumber must be a 1-based number within the lesson");
    }
    if (seen.has(update.sentenceNumber)) return fail("duplicate sentenceNumber");
    seen.add(update.sentenceNumber);
    if (typeof update.cleanedText !== "string" || update.cleanedText.trim() === "") return fail("every cleaned sentence needs non-empty cleanedText");
    const cleaned = update.cleanedText.trim();
    if (cleaned.length > MAX_SENTENCE_CHARS) return fail(`cleanedText exceeds ${MAX_SENTENCE_CHARS} characters`);
    if (update.translation !== undefined && typeof update.translation !== "string") return fail("translation must be a string");
    if ((update.translation ?? "").trim().length > MAX_TRANSLATION_CHARS) return fail(`translation exceeds ${MAX_TRANSLATION_CHARS} characters`);
    if (update.removedPatterns !== undefined && (!Array.isArray(update.removedPatterns) || update.removedPatterns.some((p) => typeof p !== "string"))) {
      return fail("removedPatterns must be a list of strings");
    }
    // Crude sanity only (no new cleaning algorithm): cleaned must not balloon
    // past the original, nor drop far more than the existing filler stripper would.
    const original = lesson.pairs[update.sentenceNumber - 1].english.trim();
    if (cleaned.length > original.length * MAX_CLEAN_GROWTH_RATIO + MAX_CLEAN_GROWTH_SLACK) {
      return fail("cleanedText is implausibly longer than the original text");
    }
    const strippedLen = stripFillersAndStutters(original).length;
    if (strippedLen > 0 && cleaned.length < strippedLen * MIN_CLEAN_KEEP_RATIO) {
      return fail("cleanedText drops implausibly much content");
    }
  }

  const keepRaw = input.keepRawTextInNote ?? true;
  const updateByPairId = new Map<string, CleanSentence>();
  for (const update of input.cleanedSentences) updateByPairId.set(lesson.pairs[update.sentenceNumber - 1].id, update);

  ports.setStore((store) => ({
    ...store,
    lessons: store.lessons.map((item) =>
      item.id !== input.lessonId
        ? item
        : {
            ...item,
            pairs: item.pairs.map((pair) => {
              const update = updateByPairId.get(pair.id);
              if (!update) return pair;
              const cleaned = update.cleanedText.trim();
              const note = keepRaw ? buildCleanNote(pair, cleaned, update) : pair.note;
              return {
                ...pair,
                english: cleaned,
                ...(update.translation !== undefined ? { vietnamese: update.translation.trim() } : {}),
                ...(note !== undefined ? { note } : {}),
              };
            }),
          },
    ),
  }));
  return { ok: true, lessonId: input.lessonId, sentenceCount: lesson.pairs.length };
}

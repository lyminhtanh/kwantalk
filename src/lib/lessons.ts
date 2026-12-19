import { nextReview, type Review } from "./review.ts";

export type GradeEvent = { id: string; at: string; ok: boolean };

export type SentencePair = {
  id: string;
  english: string;
  vietnamese: string;
  difficult: boolean;
  /** Approximate part of the lesson's recording that matches this sentence. */
  clip?: { startMs: number; endMs: number };
  /** Speaking check results: how many tries, the best and the latest match score (0 to 1). */
  stats?: { attempts: number; best: number; last: number };
  attempts?: { id: string; at: string; score: number; count?: number; best?: number }[];
  grades?: GradeEvent[];
  /** Review schedule (ADR 0011). */
  review?: Review;
  /** Short free-text note attached to this sentence (ADR 0146), e.g. raw text kept by clean (đợt 4). Absent on older Bài. */
  note?: string;
  /** Rich optional fields (ADR 0163 B1). Absent on older Bài; validated only when present. `blobUrl` is session-only and never persisted. */
  imageUrl?: string;
  visualRef?: string;
  highlightWords?: string[];
  targetHighlightWords?: string[];
  tokens?: SentenceToken[];
  speakingNotes?: { focus?: string; ipaHint?: string; stressCues?: string[] };
  audio?: SentenceAudio;
  /** System-feed pre-generated mp3 keys (ADR 0169): `tts:<lang>:<sha256>` of this sentence, absent on older/imported lessons. */
  enAudioKey?: string;
  viAudioKey?: string;
};

export type LessonLevel = "beginner" | "intermediate" | "advanced";
export type LessonMetadata = {
  thumbnailUrl?: string;
  durationMs?: number;
  level?: LessonLevel;
  topicTags?: string[];
  recordingGuide?: { mode?: "tab-audio"; autoAdvance?: boolean; loopSentence?: boolean };
  channelOrAuthor?: string;
  publishedAt?: string;
  timingMode?: string;
};
export type SentenceToken = { text: string; startChar: number; endChar: number; startMs?: number; endMs?: number; highlight?: boolean; note?: string };
export type SentenceAudio = { status?: "pending" | "recorded" | "verified"; durationMs?: number; trimStartMs?: number; trimEndMs?: number; recordedAt?: string };

/** Max length of `SentencePair.note` (ADR 0146). */
export const MAX_NOTE_CHARS = 240;

/** A Ngăn bài: the practice language a Câu is heard in, and the language its translation is in. */
export type LangCode = "vi" | "en" | "ja" | "zh" | "ko";
export type LangPair = { practice: LangCode; meaning: LangCode };

export const LANGS: readonly { code: LangCode; tts: string; vi: string; en: string }[] = [
  { code: "vi", tts: "vi-VN", vi: "Việt", en: "Vietnamese" },
  { code: "en", tts: "en-US", vi: "Anh", en: "English" },
  { code: "ja", tts: "ja-JP", vi: "Nhật", en: "Japanese" },
  { code: "zh", tts: "zh-CN", vi: "Trung", en: "Chinese" },
  { code: "ko", tts: "ko-KR", vi: "Hàn", en: "Korean" },
] as const;

export const DEFAULT_LANG_PAIR: LangPair = { practice: "en", meaning: "vi" };

const LANG_CODES = new Set<string>(LANGS.map((lang) => lang.code));

export function ttsLang(code: LangCode): string {
  return LANGS.find((lang) => lang.code === code)?.tts ?? "en-US";
}

export function langLabel(code: LangCode, ui: "vi" | "en"): string {
  const lang = LANGS.find((item) => item.code === code);
  return lang ? (ui === "en" ? lang.en : lang.vi) : code;
}

export const pairKey = (pair: LangPair): string => `${pair.practice}|${pair.meaning}`;

export const sameLangPair = (a: LangPair, b: LangPair): boolean => a.practice === b.practice && a.meaning === b.meaning;

/** The Bài's pair, or the historical English–Vietnamese default when it has none. */
export function lessonLangPair(lesson: Lesson): LangPair {
  const pair = lesson.langPair;
  if (pair && LANG_CODES.has(pair.practice) && LANG_CODES.has(pair.meaning)) return pair;
  return DEFAULT_LANG_PAIR;
}

export type Lesson = {
  id: string;
  title: string;
  createdAt: string;
  /** Last time this Bài was played/graded during playback (ADR 0066). Absent on older stores and never-listened Bài. */
  lastListenedAt?: string;
  pairs: SentencePair[];
  currentIndex: number;
  completed: boolean;
  /** Phase to resume at when reopened mid-sentence (ADR 0045). Absent on older stores. */
  playPhase?: "listen" | "speak" | "reveal";
  /** The Ngăn bài this Bài belongs to. Absent on older Bài, which are English–Vietnamese. */
  langPair?: LangPair;
  /** Free-form Nhãn on this Bài. Absent on older Bài. */
  tags?: string[];
  /** Where an imported lesson came from, so it is not imported twice (ADR 0012). */
  source?: { feed: string; item: string };
  /** Where an externally created lesson came from (ADR 0137). Distinct from `source`, the feed dedupe key. Absent on older Bài. */
  origin?: { url?: string; type?: string; name?: string };
  /** One-level pre-resegment pairs (ADR 0145). Overwritten on each resegment; absent on older Bài. */
  backupPairs?: SentencePair[];
  /** When `backupPairs` was taken (ADR 0145). Absent until a resegment saves a backup. */
  backupAt?: string;
  /** Set while the lesson is published to the learner's own Worker (ADR 0014). It is kept in backups. */
  published?: { at: string };
  sample?: boolean;
  /** Rich optional metadata (ADR 0163). Absent on older Bài. */
  coverImageUrl?: string;
  metadata?: LessonMetadata;
};

export type LessonStore = { version: 1; lessons: Lesson[] };

export function hasSentenceVisual(pair: SentencePair): boolean {
  return Boolean(pair.imageUrl?.trim() || pair.visualRef?.trim());
}

export function lessonVisualPair(lesson: Lesson): SentencePair | undefined {
  const current = lesson.pairs[lesson.currentIndex];
  if (current && hasSentenceVisual(current)) return current;
  return lesson.pairs.find(hasSentenceVisual);
}

export const STORAGE_KEY = "pimsleur.custom-lessons.v1";
export const emptyStore: LessonStore = { version: 1, lessons: [] };

export type ParseError = { line: number; kind: "multiPipe" | "missingPractice" | "needOne" };
export type ParseResult = { pairs: SentencePair[]; errors: ParseError[] };

export function parseLines(input: string, makeId: () => string = () => crypto.randomUUID()): ParseResult {
  const pairs: SentencePair[] = [];
  const errors: ParseError[] = [];
  input.split(/\r?\n/).forEach((line, index) => {
    const value = line.trim();
    if (!value) return;
    const separators = value.split("|").length - 1;
    if (separators > 1) {
      errors.push({ line: index + 1, kind: "multiPipe" });
      return;
    }
    const [english, vietnamese] = separators === 1 ? value.split("|").map((part) => part.trim()) : [value, ""];
    if (!english) {
      errors.push({ line: index + 1, kind: "missingPractice" });
      return;
    }
    pairs.push({ id: makeId(), english, vietnamese, difficult: false });
  });
  return { pairs, errors };
}

/**
 * Extracts a lesson-JSON payload from pasted text (bare, leading whitespace, or a
 * ```json fenced block). Returns the JSON substring, or null when the text is not a
 * JSON object with a non-empty `sentences` array. Cheap gate first: only texts whose
 * first non-space char is `{` (or a code fence) are parsed, so plain line pastes cost
 * nothing. Used by the assistant chat and the /import text tab so a JSON paste is
 * never line-split into garbage (`{` as sentence 1).
 */
export function detectLessonJson(input: string): string | null {
  let text = input.trim();
  const fence = /^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/.exec(text);
  if (fence) text = fence[1].trim();
  if (!text.startsWith("{")) return null;
  try {
    const v: unknown = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const sentences = (v as Record<string, unknown>).sentences;
    if (!Array.isArray(sentences) || sentences.length === 0) return null;
    return text;
  } catch { return null; }
}

/** Returns the title unchanged, or with " (n)" appended so it is unique. */
export function uniqueTitle(title: string, existing: string[]): string {
  const taken = new Set(existing.map((item) => item.trim().toLocaleLowerCase()));
  const base = title.trim();
  if (!taken.has(base.toLocaleLowerCase())) return base;
  let suffix = 2;
  while (taken.has(`${base} (${suffix})`.toLocaleLowerCase())) suffix += 1;
  return `${base} (${suffix})`;
}

function isPair(value: unknown): value is SentencePair {
  if (!value || typeof value !== "object") return false;
  const pair = value as Partial<SentencePair>;
  return (
    typeof pair.id === "string" && pair.id !== "" &&
    typeof pair.english === "string" && pair.english.trim() !== "" &&
    typeof pair.vietnamese === "string" &&
    typeof pair.difficult === "boolean" &&
    (pair.clip === undefined || (typeof pair.clip === "object" && pair.clip !== null && Number.isFinite(pair.clip.startMs) && Number.isFinite(pair.clip.endMs))) &&
    (pair.stats === undefined || (typeof pair.stats === "object" && pair.stats !== null && Number.isFinite(pair.stats.attempts) && Number.isFinite(pair.stats.best) && Number.isFinite(pair.stats.last))) &&
    (pair.attempts === undefined || (Array.isArray(pair.attempts) && pair.attempts.every((attempt) =>
      typeof attempt.id === "string" && attempt.id !== "" && typeof attempt.at === "string"
      && Number.isFinite(Date.parse(attempt.at)) && Number.isFinite(attempt.score) && attempt.score >= 0 && attempt.score <= 1
      && (attempt.count === undefined || (Number.isInteger(attempt.count) && attempt.count > 0))
      && (attempt.best === undefined || (Number.isFinite(attempt.best) && attempt.best >= 0 && attempt.best <= 1))))) &&
    (pair.grades === undefined || (Array.isArray(pair.grades) && pair.grades.every((grade) =>
      typeof grade.id === "string" && grade.id !== "" && typeof grade.at === "string" && Number.isFinite(Date.parse(grade.at)) && typeof grade.ok === "boolean"))) &&
    (pair.review === undefined || (typeof pair.review === "object" && pair.review !== null && Number.isInteger(pair.review.step) && Number.isFinite(pair.review.due))) &&
    (pair.note === undefined || (typeof pair.note === "string" && pair.note.length < 241)) &&
    (pair.enAudioKey === undefined || (typeof pair.enAudioKey === "string" && /^tts:en:[0-9a-f]{64}$/.test(pair.enAudioKey))) &&
    (pair.viAudioKey === undefined || (typeof pair.viAudioKey === "string" && /^tts:vi:[0-9a-f]{64}$/.test(pair.viAudioKey))) &&
    (pair.imageUrl === undefined || (typeof pair.imageUrl === "string" && pair.imageUrl !== "")) &&
    (pair.visualRef === undefined || typeof pair.visualRef === "string") &&
    (pair.highlightWords === undefined || (Array.isArray(pair.highlightWords) && pair.highlightWords.every((w) => typeof w === "string"))) &&
    (pair.targetHighlightWords === undefined || (Array.isArray(pair.targetHighlightWords) && pair.targetHighlightWords.every((w) => typeof w === "string"))) &&
    (pair.tokens === undefined || (Array.isArray(pair.tokens) && pair.tokens.every((t) => t && typeof t === "object" && typeof t.text === "string" && Number.isInteger(t.startChar) && Number.isInteger(t.endChar) && t.startChar >= 0 && t.endChar >= t.startChar && (t.startMs === undefined || Number.isFinite(t.startMs)) && (t.endMs === undefined || Number.isFinite(t.endMs)) && (t.highlight === undefined || typeof t.highlight === "boolean") && (t.note === undefined || typeof t.note === "string")))) &&
    (pair.speakingNotes === undefined || (typeof pair.speakingNotes === "object" && pair.speakingNotes !== null && !Array.isArray(pair.speakingNotes) && (pair.speakingNotes.focus === undefined || typeof pair.speakingNotes.focus === "string") && (pair.speakingNotes.ipaHint === undefined || typeof pair.speakingNotes.ipaHint === "string") && (pair.speakingNotes.stressCues === undefined || (Array.isArray(pair.speakingNotes.stressCues) && pair.speakingNotes.stressCues.every((s) => typeof s === "string"))))) &&
    (pair.audio === undefined || (typeof pair.audio === "object" && pair.audio !== null && !Array.isArray(pair.audio) && !("blobUrl" in pair.audio) && (pair.audio.status === undefined || pair.audio.status === "pending" || pair.audio.status === "recorded" || pair.audio.status === "verified") && (pair.audio.durationMs === undefined || Number.isFinite(pair.audio.durationMs)) && (pair.audio.trimStartMs === undefined || Number.isFinite(pair.audio.trimStartMs)) && (pair.audio.trimEndMs === undefined || Number.isFinite(pair.audio.trimEndMs)) && (pair.audio.recordedAt === undefined || typeof pair.audio.recordedAt === "string")))
  );
}

function isLesson(value: unknown): value is Lesson {
  if (!value || typeof value !== "object") return false;
  const lesson = value as Partial<Lesson>;
  return (
    typeof lesson.id === "string" && lesson.id !== "" &&
    typeof lesson.title === "string" && lesson.title.trim() !== "" &&
    typeof lesson.createdAt === "string" &&
    (lesson.lastListenedAt === undefined || (typeof lesson.lastListenedAt === "string" && lesson.lastListenedAt !== "" && Number.isFinite(Date.parse(lesson.lastListenedAt)))) &&
    typeof lesson.completed === "boolean" &&
    Array.isArray(lesson.pairs) && lesson.pairs.every(isPair) &&
    Number.isInteger(lesson.currentIndex) &&
    (lesson.currentIndex as number) >= 0 &&
    (lesson.currentIndex as number) <= Math.max(0, lesson.pairs.length - 1) &&
    (lesson.langPair === undefined || (typeof lesson.langPair === "object" && lesson.langPair !== null && LANG_CODES.has(lesson.langPair.practice) && LANG_CODES.has(lesson.langPair.meaning))) &&
    (lesson.tags === undefined || (Array.isArray(lesson.tags) && lesson.tags.every((tag) => typeof tag === "string"))) &&
    (lesson.source === undefined || (typeof lesson.source === "object" && lesson.source !== null && typeof lesson.source.feed === "string" && typeof lesson.source.item === "string")) &&
    (lesson.origin === undefined || (typeof lesson.origin === "object" && lesson.origin !== null && !Array.isArray(lesson.origin) &&
      Object.keys(lesson.origin).every((key) => key === "url" || key === "type" || key === "name") &&
      (lesson.origin.url === undefined || typeof lesson.origin.url === "string") &&
      (lesson.origin.type === undefined || typeof lesson.origin.type === "string") &&
      (lesson.origin.name === undefined || typeof lesson.origin.name === "string"))) &&
    (lesson.backupPairs === undefined || (Array.isArray(lesson.backupPairs) && lesson.backupPairs.every(isPair))) &&
    (lesson.backupAt === undefined || (typeof lesson.backupAt === "string" && lesson.backupAt !== "" && Number.isFinite(Date.parse(lesson.backupAt)))) &&
    (lesson.published === undefined || (typeof lesson.published === "object" && lesson.published !== null && typeof lesson.published.at === "string")) &&
    (lesson.sample === undefined || typeof lesson.sample === "boolean") &&
    (lesson.playPhase === undefined || lesson.playPhase === "listen" || lesson.playPhase === "speak" || lesson.playPhase === "reveal") &&
    (lesson.coverImageUrl === undefined || (typeof lesson.coverImageUrl === "string" && lesson.coverImageUrl !== "")) &&
    (lesson.metadata === undefined || (typeof lesson.metadata === "object" && lesson.metadata !== null && !Array.isArray(lesson.metadata) &&
      (lesson.metadata.thumbnailUrl === undefined || typeof lesson.metadata.thumbnailUrl === "string") &&
      (lesson.metadata.channelOrAuthor === undefined || typeof lesson.metadata.channelOrAuthor === "string") &&
      (lesson.metadata.publishedAt === undefined || typeof lesson.metadata.publishedAt === "string") &&
      (lesson.metadata.timingMode === undefined || typeof lesson.metadata.timingMode === "string") &&
      (lesson.metadata.durationMs === undefined || Number.isFinite(lesson.metadata.durationMs)) &&
      (lesson.metadata.level === undefined || lesson.metadata.level === "beginner" || lesson.metadata.level === "intermediate" || lesson.metadata.level === "advanced") &&
      (lesson.metadata.topicTags === undefined || (Array.isArray(lesson.metadata.topicTags) && lesson.metadata.topicTags.every((t) => typeof t === "string"))) &&
      (lesson.metadata.recordingGuide === undefined || (typeof lesson.metadata.recordingGuide === "object" && lesson.metadata.recordingGuide !== null && (lesson.metadata.recordingGuide.mode === undefined || lesson.metadata.recordingGuide.mode === "tab-audio") && (lesson.metadata.recordingGuide.autoAdvance === undefined || typeof lesson.metadata.recordingGuide.autoAdvance === "boolean") && (lesson.metadata.recordingGuide.loopSentence === undefined || typeof lesson.metadata.recordingGuide.loopSentence === "boolean")))))
  );
}

/** Most-recently-listened first (ADR 0066). Bài with a timestamp come before those without; those without keep reversed store order (previous Home behaviour); ties keep reversed store order. Stable, does not mutate. */
export function byLastListenedDesc(lessons: readonly Lesson[]): Lesson[] {
  return lessons.map((lesson, index) => ({ lesson, index }))
    .sort((a, b) => {
      const at = a.lesson.lastListenedAt ? Date.parse(a.lesson.lastListenedAt) : Number.NaN;
      const bt = b.lesson.lastListenedAt ? Date.parse(b.lesson.lastListenedAt) : Number.NaN;
      const aHas = Number.isFinite(at), bHas = Number.isFinite(bt);
      if (aHas && bHas && at !== bt) return bt - at;
      if (aHas !== bHas) return aHas ? -1 : 1;
      return b.index - a.index;
    }).map(({ lesson }) => lesson);
}

export function isLessonStore(value: unknown): value is LessonStore {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<LessonStore>;
  if (data.version !== 1 || !Array.isArray(data.lessons) || !data.lessons.every(isLesson)) return false;
  const ids = new Set<string>();
  for (const lesson of data.lessons) {
    if (ids.has(lesson.id)) return false;
    ids.add(lesson.id);
  }
  return true;
}

/** Adds imported lessons; any ID or title collision keeps both with a new ID and title. */
/** Like mergeImport, but also says which id each imported lesson ended up with (by position in `imported.lessons`). */
export function mergeImportWithIds(current: LessonStore, imported: LessonStore, makeId: () => string = () => crypto.randomUUID()): { store: LessonStore; newIds: string[] } {
  const ids = new Set(current.lessons.map((lesson) => lesson.id));
  const titles = current.lessons.map((lesson) => lesson.title);
  const added: Lesson[] = [];
  for (const lesson of imported.lessons) {
    const titleTaken = titles.some((title) => title.trim().toLocaleLowerCase() === lesson.title.trim().toLocaleLowerCase());
    const next = { ...lesson };
    if (ids.has(lesson.id)) {
      next.id = makeId();
      // The public copy is under the old id, so the new lesson is not the published one.
      delete next.published;
    }
    if (titleTaken) next.title = uniqueTitle(lesson.title, titles);
    ids.add(next.id);
    titles.push(next.title);
    added.push(next);
  }
  return { store: { version: 1, lessons: [...current.lessons, ...added] }, newIds: added.map((lesson) => lesson.id) };
}

export function mergeImport(current: LessonStore, imported: LessonStore, makeId: () => string = () => crypto.randomUUID()): LessonStore {
  return mergeImportWithIds(current, imported, makeId).store;
}

export const PAUSE_PRESETS = [0.7, 1.1, 1.8] as const;
export type PausePreset = (typeof PAUSE_PRESETS)[number];

export function neighbourPauseScale(scale: number, dir: -1 | 1): PausePreset {
  const i = PAUSE_PRESETS.indexOf(snapPauseScale(scale));
  return PAUSE_PRESETS[Math.min(PAUSE_PRESETS.length - 1, Math.max(0, i + dir))];
}

export function snapPauseScale(scale: number): PausePreset {
  if (!Number.isFinite(scale)) return 1.1;
  if (scale <= 0.9) return 0.7;
  if (scale <= 1.45) return 1.1;
  return 1.8;
}

export const SAMPLE_LESSON_ID = "kwankii-sample-v1";

export function buildSampleLesson(makeId: () => string = () => crypto.randomUUID(), createdAt: string = new Date().toISOString()): Lesson {
  const pairs: Array<[string, string]> = [
    ["I would like a cup of coffee.", "Tôi muốn một tách cà phê."],
    ["Could I see the menu, please?", "Cho tôi xem thực đơn với?"],
    ["How much is this?", "Cái này bao nhiêu tiền?"],
    ["Thank you very much.", "Cảm ơn bạn rất nhiều."],
  ];
  return {
    id: SAMPLE_LESSON_ID,
    title: "Bài mẫu",
    createdAt,
    pairs: pairs.map(([english, vietnamese]) => ({ id: makeId(), english, vietnamese, difficult: false })),
    currentIndex: 0,
    completed: false,
    sample: true,
  };
}

/** A dismissed sample lesson never reappears (reload or sync merge re-adding it). */
export function withoutSampleLesson(lessons: Lesson[]): Lesson[] {
  return lessons.filter((lesson) => lesson.id !== SAMPLE_LESSON_ID && lesson.sample !== true);
}

export function pauseMs(text: string, scale: number): number {
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const units = Math.max(words, Math.ceil(trimmed.replace(/\s+/g, "").length / 6));
  return Math.round((1800 + units * 500) * scale);
}

export type PracticeOrder = "vi-first" | "en-first";

export type PlayStep = { text: string; lang: string; pairIndex: number; pauseAfterMs: number; kind: "prompt" | "model" | "reveal"; listen: boolean };

export function stepsForPair(pair: SentencePair, pairIndex: number, scale: number, order: PracticeOrder, speakVi: boolean, langPair: LangPair = DEFAULT_LANG_PAIR): PlayStep[] {
  const practiceLang = ttsLang(langPair.practice);
  const meaningLang = ttsLang(langPair.meaning);
  const revealStep = (): PlayStep => ({ text: "", lang: practiceLang, pairIndex, pauseAfterMs: 0, kind: "reveal", listen: false });
  const longPause = pauseMs(pair.english, scale);
  const shortPause = Math.round(600 * scale);
  if (order === "en-first") {
    const steps: PlayStep[] = [
      { text: pair.english, lang: practiceLang, pairIndex, pauseAfterMs: longPause, kind: "prompt", listen: true },
      revealStep(),
    ];
    if (speakVi && pair.vietnamese.trim()) {
      steps.push({ text: pair.vietnamese, lang: meaningLang, pairIndex, pauseAfterMs: shortPause, kind: "model", listen: false });
    }
    return steps;
  }
  const steps: PlayStep[] = [];
  if (pair.vietnamese.trim()) {
    steps.push({ text: pair.vietnamese, lang: meaningLang, pairIndex, pauseAfterMs: longPause, kind: "prompt", listen: true });
    steps.push({ text: pair.english, lang: practiceLang, pairIndex, pauseAfterMs: shortPause, kind: "model", listen: false });
  } else {
    steps.push({ text: pair.english, lang: practiceLang, pairIndex, pauseAfterMs: longPause, kind: "model", listen: true });
  }
  steps.push({ text: pair.english, lang: practiceLang, pairIndex, pauseAfterMs: shortPause, kind: "model", listen: false });
  steps.push(revealStep());
  return steps;
}

/** Wall-clock ms a recorded clip stays audible at `rate`: the pause between steps must end when the clip does (ADR 0074). */
export function clipWaitMs(clip: { startMs: number; endMs: number }, rate = 1): number {
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  return Math.max((clip.endMs - clip.startMs) / safeRate, 0);
}

/** True when a step is the practice-language sentence itself — the only step a recorded clip may play (ADR 0074). */
export function stepIsPracticeSentence(step: PlayStep, pair: SentencePair, langPair: LangPair = DEFAULT_LANG_PAIR): boolean {
  return step.text === pair.english && step.lang === ttsLang(langPair.practice);
}

/**
 * Text edit of one sentence (ADR 0074): editing english drops the recorded clip (the old
 * audio no longer matches the words); editing vietnamese keeps it. Progress is cleared either way.
 */
export function editPairText(pair: SentencePair, field: "english" | "vietnamese", value: string): SentencePair {
  if (pair[field] === value) return pair;
  const edited: SentencePair = { ...pair, [field]: value };
  delete edited.stats;
  delete edited.review;
  delete edited.attempts;
  if (field === "english") delete edited.clip;
  // The system key is a hash of the sentence text (ADR 0169): editing the text orphans it.
  if (field === "english") delete edited.enAudioKey;
  else delete edited.viAudioKey;
  return edited;
}

export function promptTextForPair(pair: SentencePair, order: PracticeOrder): string {
  if (order === "en-first") return pair.english;
  return pair.vietnamese.trim() ? pair.vietnamese : pair.english;
}

/** One heard answer: updates the speaking stats. */
export function withAttempt(pair: SentencePair, score: number): SentencePair {
  const before = pair.stats ?? { attempts: 0, best: 0, last: 0 };
  const now = new Date();
  const attempts = [...(pair.attempts ?? [])];
  if (!attempts.length && before.attempts > 0) {
    attempts.push({
      id: `legacy:${pair.id}`,
      at: new Date(now.getTime() - 1).toISOString(),
      score: before.last,
      count: before.attempts,
      best: before.best,
    });
  }
  attempts.push({ id: crypto.randomUUID(), at: now.toISOString(), score });
  return { ...pair, attempts, stats: { attempts: before.attempts + 1, best: Math.max(before.best, score), last: score } };
}

/** Per-sentence LATEST non-silent result for the lesson tally: loop/replay re-speaks replace, never add. */
export function applyLatestTally(byPair: Map<string, boolean>, key: string, correct: boolean): { correct: number; total: number } {
  byPair.set(key, correct);
  let c = 0;
  for (const v of byPair.values()) if (v) c += 1;
  return { correct: c, total: byPair.size };
}

export function withGrade(pair: SentencePair, ok: boolean, now: number, id: string = crypto.randomUUID()): SentencePair {
  if (pair.grades?.some((grade) => grade.id === id)) return pair;
  return {
    ...pair,
    difficult: !ok,
    review: nextReview(pair.review, ok, now),
    grades: [...(pair.grades ?? []), { id, at: new Date(now).toISOString(), ok }],
  };
}

/** Fresh copy: new lesson+pair ids, keeps text/clip/tags/langPair, drops progress/review/grades/attempts/stats and published/source/sample (ADR 0042). */
export function duplicateLesson(lesson: Lesson, existingTitles: string[], makeId: () => string = () => crypto.randomUUID(), createdAt: string = new Date().toISOString()): Lesson {
  const dup: Lesson = {
    id: makeId(),
    title: uniqueTitle(lesson.title, existingTitles),
    createdAt,
    pairs: lesson.pairs.map((pair) => ({
      id: makeId(),
      english: pair.english,
      vietnamese: pair.vietnamese,
      difficult: false,
      ...(pair.clip ? { clip: { ...pair.clip } } : {}),
      ...(pair.enAudioKey ? { enAudioKey: pair.enAudioKey } : {}),
      ...(pair.viAudioKey ? { viAudioKey: pair.viAudioKey } : {}),
    })),
    currentIndex: 0,
    completed: false,
    ...(lesson.langPair ? { langPair: { ...lesson.langPair } } : {}),
    ...(lesson.tags ? { tags: [...lesson.tags] } : {}),
  };
  return dup;
}

/** Minimal structural shapes for the ADR 0163 B2 token builder (decisions 3-4). */
export type HighlightTokenLike = {
  text: string;
  startChar: number;
  endChar: number;
  startMs?: number;
  endMs?: number;
  highlight?: boolean;
  note?: string;
};

export type HighlightSourceLike = {
  tokens?: readonly HighlightTokenLike[] | null;
  highlightWords?: readonly string[] | null;
};

export type HighlightSpan = {
  startChar: number;
  endChar: number;
  text: string;
  /** Explicit token text, or the highlight word that produced this span. */
  word: string;
  source: "token" | "highlightWord";
};

function mergeHighlightSpans(spans: HighlightSpan[]): HighlightSpan[] {
  const sorted = [...spans].sort((a, b) => a.startChar - b.startChar || a.endChar - b.endChar || a.word.localeCompare(b.word));
  const merged: HighlightSpan[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (last && span.startChar <= last.endChar && span.word === last.word) {
      // Same word overlapping/touching itself: extend rather than duplicate (deterministic).
      if (span.endChar > last.endChar) last.endChar = span.endChar; // text is recomputed from the merged range by the caller
    } else if (last && span.startChar < last.endChar) {
      // Overlapping spans from different words/tokens: merge into the earlier span, keeping its word.
      if (span.endChar > last.endChar) last.endChar = span.endChar;
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

/**
 * Pure, deterministic highlight spans for `text` (ADR 0163 decisions 3-4, batch B2).
 * Valid explicit tokens win: integer, in-bounds, non-empty spans whose token
 * text exactly matches `text.slice(startChar, endChar)`; invalid tokens are
 * dropped. Only when no valid token remains does it fall back to
 * case-insensitive, literal substring searches for each `highlightWords`
 * entry (multi-word phrases included; regex-special characters are literal;
 * missing words are skipped). Never throws on empty/missing input.
 * Overlapping spans are merged and the result is sorted by startChar.
 */
export function buildHighlightSpans(
  text: string | null | undefined,
  source: HighlightSourceLike | null | undefined,
): HighlightSpan[] {
  if (typeof text !== "string" || text.length === 0) return [];
  const input = source ?? {};
  const exactText = (span: HighlightSpan): HighlightSpan => ({ ...span, text: text.slice(span.startChar, span.endChar) });

  const tokenSpans: HighlightSpan[] = [];
  for (const token of input.tokens ?? []) {
    if (!token || typeof token.text !== "string" || token.text.length === 0) continue;
    const { startChar, endChar } = token;
    if (!Number.isInteger(startChar) || !Number.isInteger(endChar)) continue;
    if (startChar < 0 || endChar > text.length || startChar >= endChar) continue;
    if (text.slice(startChar, endChar) !== token.text) continue;
    tokenSpans.push({ startChar, endChar, text: token.text, word: token.text, source: "token" });
  }
  if (tokenSpans.length > 0) return mergeHighlightSpans(tokenSpans).map(exactText);

  const spans: HighlightSpan[] = [];
  const lowerText = text.toLocaleLowerCase();
  for (const rawWord of input.highlightWords ?? []) {
    if (typeof rawWord !== "string") continue;
    const word = rawWord; // literal: no trim/normalisation beyond empty check, phrases keep inner spaces
    if (word.length === 0) continue;
    const needle = word.toLocaleLowerCase();
    let from = 0;
    while (from <= text.length - needle.length) {
      const found = lowerText.indexOf(needle, from);
      if (found === -1) break;
      spans.push({ startChar: found, endChar: found + needle.length, text: text.slice(found, found + needle.length), word, source: "highlightWord" });
      from = found + Math.max(1, needle.length);
    }
  }
  return mergeHighlightSpans(spans).map(exactText);
}

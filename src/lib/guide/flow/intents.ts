import { tokenize } from "../tokenize.ts";

export type CommunityIntent = "publish" | "unpublish" | "search";

/** Reads "đăng bài", "gỡ bài" and "tìm bài ..." from a typed message. Anything else is a plain question. */
export function matchCommunityIntent(text: string): CommunityIntent | null {
  const words = new Set(tokenize(text));
  const about = words.has("bai") || words.has("lesson") || words.has("lessons") || (words.has("cong") && words.has("dong")) || words.has("community");
  if (words.has("unpublish") || (words.has("go") && words.has("bai")) || (words.has("ngung") && words.has("dang"))) return "unpublish";
  if ((words.has("tim") || words.has("find") || words.has("search")) && about) return "search";
  if (words.has("publish") || (words.has("dang") && words.has("bai")) || (words.has("chia") && words.has("se") && words.has("bai"))) return "publish";
  return null;
}

/** True for a message about the review schedule, such as "lịch ôn" or "schedule". */
export function matchScheduleIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  return words.has("schedule") || (words.has("lich") && words.has("on"));
}

export type DriveSyncIntent = "drive" | "generic";

/** Reads "đồng bộ google drive" as the Drive route and a bare "đồng bộ" as a route choice. */
export function matchDriveSyncIntent(text: string): DriveSyncIntent | null {
  const words = new Set(tokenize(text));
  if (words.has("drive")) return "drive";
  if (words.has("google") && (words.has("dong") || words.has("bo") || words.has("sync"))) return "drive";
  if (((words.has("dong") && words.has("bo")) || words.has("sync")) && words.size <= 5) return "generic";
  return null;
}

/** True for a device-transfer question ("chuyển bài sang thiết bị khác/máy khác", "move lessons to another device"): it must land on the backup guide page, never a flow or a generic search (R3 HIGH). */
export function matchDeviceTransferIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  const move = words.has("chuyen") || words.has("move") || words.has("transfer");
  const aboutLesson = words.has("bai") || words.has("lesson") || words.has("lessons");
  const device = words.has("may") || words.has("thiet") || words.has("device") || words.has("phone") || words.has("dien") || words.has("thoai") || words.has("khac");
  return move && aboutLesson && device;
}

/** True for a message about turning language-pair vaults (Ngăn bài) on or off, such as "bật ngăn bài" or "nhiều ngôn ngữ". */
export function matchVaultIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  return words.has("vault") || words.has("vaults") || words.has("ngan") || words.has("multi")
    || (words.has("nhieu") && words.has("ngon") && words.has("ngu"));
}

/** True for a typed backup command such as "sao lưu tất cả bài ngay bây giờ" or "backup now" (V5). Definition questions ("sao lưu là gì?") stay on the guide search. */
export function matchBackupIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  const aboutBackup = words.has("backup") || ((words.has("luu") || words.has("save")) && (words.has("bai") || words.has("tat") || words.has("ngay") || words.has("now") || words.has("export") || words.has("xuat") || words.has("backup")));
  const action = words.has("ngay") || words.has("now") || words.has("tat") || words.has("export") || words.has("xuat") || words.has("backup") || (words.has("luu") && words.has("bai"));
  return aboutBackup && action && !isDefinitionQuestion(text, words);
}

/** True for a message that asks to turn pasted text into a new lesson, such as "tạo bài từ văn bản". */
export function matchCreateLessonIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  const aboutLesson = words.has("bai") || words.has("lesson") || words.has("lessons");
  const create = words.has("tao") || words.has("create") || words.has("them") || words.has("nhap");
  const fromText = words.has("tu") || words.has("van") || words.has("text") || words.has("dan") || words.has("paste") || words.has("cau");
  return aboutLesson && create && fromText;
}

/** A definition question ("tách câu là gì?", "dịch câu này là gì?") asks for an explanation, not for a tool run (ADR 0161). */
function isDefinitionQuestion(text: string, words: Set<string>): boolean {
  const plain = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return /\bla gi\b/.test(plain) || /\blam sao\b/.test(plain) || (words.has("what") && words.has("is"));
}

/** True for a message that asks to re-split/merge the sentences of an existing lesson, such as "tách câu bài này" or "tách câu này thành 2 câu ngắn". */
export function matchResegmentIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  const aboutLesson = words.has("bai") || words.has("lesson") || words.has("lessons") || words.has("sentences") || words.has("sentence") || words.has("cau");
  const resegment = words.has("tach") || words.has("gop") || words.has("resegment") || words.has("chia") || words.has("sap");
  return aboutLesson && resegment && !isDefinitionQuestion(text, words);
}


/** True for a message asking to (re)translate sentences of a lesson, such as "dịch lại bản dịch bài này" or "Dịch lại câu này sang tiếng Việt: …". A trailing "?" alone does not turn a request into a question (ADR 0161). */
export function matchEnrichIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  const aboutLesson = words.has("bai") || words.has("lesson") || words.has("lessons") || words.has("cau") || words.has("sentences") || words.has("sentence");
  const translate = words.has("dich") || words.has("translate") || words.has("translation") || (words.has("ban") && words.has("dich"));
  return aboutLesson && translate && !isDefinitionQuestion(text, words);
}

/** True for a message asking to clean fillers/repetitions from a lesson, such as "dọn lặp từ trong bài này" or "Dọn các câu trùng lặp trong bài này". */
export function matchCleanIntent(text: string): boolean {
  const words = new Set(tokenize(text));
  const aboutLesson = words.has("bai") || words.has("lesson") || words.has("lessons") || words.has("cau") || words.has("transcript") || words.has("sentences");
  const clean = words.has("clean") || words.has("filler") || words.has("stutter") || (words.has("don") && (words.has("lap") || words.has("tu") || words.has("trung") || words.has("cau") || words.has("bai") || words.has("um") || words.has("ngap"))) || (words.has("lap") && words.has("tu")) || (words.has("ngap") && words.has("ngung")) || (words.has("xoa") && (words.has("lap") || words.has("tu") || words.has("trung") || words.has("um")));
  return aboutLesson && clean && !isDefinitionQuestion(text, words);
}

/** Resolves which lesson a chat tool shortcut means (ADR 0161): a quoted sentence belonging to a lesson, its title mentioned in the message, or the library's only lesson. */
export function resolveChatLesson<T extends { title: string; pairs: { english: string }[] }>(lessons: T[], text: string): T | undefined {
  const haystack = text.toLowerCase();
  return lessons.find((item) => item.pairs.some((pair) => pair.english.trim().length > 3 && haystack.includes(pair.english.trim().toLowerCase())))
    ?? lessons.find((item) => item.title.trim().length > 2 && haystack.includes(item.title.trim().toLowerCase()))
    ?? (lessons.length === 1 ? lessons[0] : undefined);
}

/** True for a message that asks for the terminal script setup itself, such as "cài bằng script". It jumps straight to the script path, skipping the method choice. */
export function wantsScriptSetup(text: string): boolean {
  const words = new Set(tokenize(text));
  return words.has("script") && (words.has("cai") || words.has("install") || words.has("setup") || words.has("dung") || words.has("use"));
}

/** True for a message that asks to be walked through the Cloudflare setup, such as "cài cloudflare từng bước". Plain questions go to the guide pages. */
export function wantsStepByStepSetup(text: string): boolean {
  const words = new Set(tokenize(text));
  const stepByStep = (words.has("tung") && words.has("buoc")) || (words.has("step") && words.has("by"));
  const aboutCloudflare = ["cloudflare", "worker", "cloud", "dam", "giong"].some((word) => words.has(word));
  return stepByStep && aboutCloudflare;
}

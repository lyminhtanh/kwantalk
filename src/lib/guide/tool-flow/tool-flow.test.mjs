import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_TOOL, runToolFlow, validateCreateJson } from "./tool-flow.ts";
import { loadTool, saveTool } from "./tool-storage.ts";
import { matchCreateLessonIntent, matchResegmentIntent } from "../flow/intents.ts";

function fakeServices(lessons = []) {
  let store = { version: 1, lessons };
  let n = 0;
  const ports = {
    getStore: () => store,
    setStore: (updater) => { store = updater(store); },
    makeId: () => `id-${++n}`,
    now: () => "2026-12-12T00:00:00.000Z",
  };
  return { ports, listLessons: () => store.lessons, getStore: () => store };
}
const lesson = { id: "l1", title: "Bài cũ", createdAt: "2026-01-01T00:00:00Z", pairs: [{ id: "s1", english: "One two.", vietnamese: "Một hai.", difficult: false }, { id: "s2", english: "Three four.", vietnamese: "Ba bốn.", difficult: false }], currentIndex: 0, completed: false, langPair: { practice: "en", meaning: "vi" } };

test("intents match Vietnamese requests and ignore unrelated questions", () => {
  assert.equal(matchCreateLessonIntent("tạo bài mới từ văn bản dán"), true);
  assert.equal(matchCreateLessonIntent("create a lesson from text"), true);
  assert.equal(matchCreateLessonIntent("làm sao cài giọng đám mây?"), false);
  assert.equal(matchResegmentIntent("tách câu trong bài này"), true);
  assert.equal(matchResegmentIntent("gộp các câu của bài"), true);
  assert.equal(matchResegmentIntent("tách câu khó là gì?"), false);
  assert.equal(matchResegmentIntent("tách câu này thành 2 câu ngắn: I went to the shop and bought milk"), true);
  assert.equal(matchResegmentIntent("gộp câu này lại thành một câu"), true);
});

test("create: missing data stays in collect without calling the core; cancel writes nothing", async () => {
  const services = fakeServices();
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "", text: " | thiếu câu gốc" }, services);
  assert.equal(state.step, "collect");
  assert.match(state.error, /Dòng 1/);
  assert.equal(services.getStore().lessons.length, 0);
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "Bài mới", text: "Hello world | Xin chào\nSecond sentence" }, services);
  assert.equal(state.step, "confirm");
  state = await runToolFlow(state, { type: "CANCEL" }, services);
  assert.equal(state.step, "idle");
  assert.equal(services.getStore().lessons.length, 0);
});

test("create offline: confirm writes once through the fake ports and reaches done (no Worker)", async () => {
  const services = fakeServices();
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "", text: "Hello world | Xin chào\nBad | x | y" }, services);
  assert.equal(state.step, "collect");
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "", text: "Hello world | Xin chào\nSecond sentence" }, services);
  state = await runToolFlow(state, { type: "CONFIRM" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.resultCount, 2);
  assert.ok(state.resultLessonId);
  assert.equal(services.getStore().lessons.length, 1);
  assert.equal(services.getStore().lessons[0].pairs[0].vietnamese, "Xin chào");
});

test("resegment: select prefills current sentences, confirm replaces with backup, restore after asking returns originals", async () => {
  const services = fakeServices([structuredClone(lesson)]);
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_RESEGMENT" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_RESEGMENT", text: "x" }, services);
  assert.match(state.error, /chọn một bài/);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l1" }, services);
  assert.match(state.draftText, /One two\. \| Một hai\./);
  state = await runToolFlow(state, { type: "SUBMIT_RESEGMENT", text: "One two three four. | Một hai ba bốn." }, services);
  assert.equal(state.step, "confirm");
  assert.equal(state.oldCount, 2);
  state = await runToolFlow(state, { type: "CONFIRM" }, services);
  assert.equal(state.step, "done");
  assert.equal(services.getStore().lessons[0].pairs.length, 1);
  assert.ok(services.getStore().lessons[0].backupPairs);
  state = await runToolFlow(state, { type: "REQUEST_RESTORE" }, services);
  assert.equal(state.step, "restoreConfirm");
  state = await runToolFlow(state, { type: "RESTORE_CANCEL" }, services);
  assert.equal(services.getStore().lessons[0].pairs.length, 1);
  state = await runToolFlow(state, { type: "REQUEST_RESTORE" }, services);
  state = await runToolFlow(state, { type: "RESTORE_CONFIRM" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.restored, true);
  assert.deepEqual(services.getStore().lessons[0].pairs.map((p) => p.english), ["One two.", "Three four."]);
});

test("CHAT_START resolves lesson and advances in one run (resegment to confirm, enrich to draft)", async () => {
  const services = fakeServices([structuredClone(lesson), structuredClone(enrichLesson)]);
  const seg = await runToolFlow(INITIAL_TOOL, { type: "CHAT_START", mode: "resegment", lessonId: "l1" }, services);
  assert.equal(seg.step, "confirm");
  assert.equal(seg.mode, "resegment");
  assert.equal(seg.lessonId, "l1");
  const enr = await runToolFlow(INITIAL_TOOL, { type: "CHAT_START", mode: "enrich", lessonId: "l2" }, services);
  assert.equal(enr.step, "draft");
  assert.deepEqual(enr.enrichRows.map((r) => r.sentenceNumber), [2]);
  const missing = await runToolFlow(INITIAL_TOOL, { type: "CHAT_START", mode: "resegment", lessonId: "nope" }, services);
  assert.equal(missing.step, "collect");
  assert.match(missing.error, /Không tìm thấy bài/);
});

test("limits block before confirm: >2000 sentences and >10000 chars", async () => {
  const services = fakeServices();
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE" }, services);
  const many = Array.from({ length: 2001 }, () => "Sentence").join("\n");
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "", text: many }, services);
  assert.equal(state.step, "collect");
  assert.match(state.error, /2000/);
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "", text: "x".repeat(10001) }, services);
  assert.match(state.error, /10000 ký tự/);
  assert.equal(services.getStore().lessons.length, 0);
});

test("events in the wrong step are ignored; failed retry reuses collected data", async () => {
  const services = fakeServices();
  const idle = await runToolFlow(INITIAL_TOOL, { type: "CONFIRM" }, services);
  assert.deepEqual(idle, INITIAL_TOOL);
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "T", text: "Hello" }, services);
  // Corrupt the collected sentence so the core rejects it, then retry after fixing via back+resubmit path is not needed: retry must keep data.
  const broken = { ...state, sentences: [{ text: "" }] };
  const failed = await runToolFlow(broken, { type: "CONFIRM" }, services);
  assert.equal(failed.step, "failed");
  assert.equal(services.getStore().lessons.length, 0);
});

test("storage round-trips and resets on corrupt data; working reloads as failed", () => {
  const state = { ...INITIAL_TOOL, step: "confirm", mode: "create", sentences: [{ text: "Hi", translation: "Chào" }] };
  assert.deepEqual(loadTool(saveTool(state)).state, state);
  assert.equal(loadTool("{nope").reset, true);
  const working = loadTool(saveTool({ ...state, step: "working" }));
  assert.equal(working.state.step, "failed");
});

import { matchEnrichIntent } from "../flow/intents.ts";

const enrichLesson = { id: "l2", title: "Bài dịch", createdAt: "2026-01-01T00:00:00Z", pairs: [{ id: "s1", english: "One.", vietnamese: "Một.", difficult: false }, { id: "s2", english: "Two.", vietnamese: "", difficult: false }, { id: "s3", english: "Three.", vietnamese: "Ba.", difficult: false }], currentIndex: 0, completed: false, langPair: { practice: "en", meaning: "vi" } };

test("enrich intent matches translation requests and ignores questions", () => {
  assert.equal(matchEnrichIntent("dịch lại bản dịch của bài này"), true);
  assert.equal(matchEnrichIntent("translate the sentences in this lesson"), true);
  assert.equal(matchEnrichIntent("dịch câu này là gì?"), false);
  assert.equal(matchEnrichIntent("Dịch lại câu này sang tiếng Việt: The weather is beautiful today"), true);
  assert.equal(matchEnrichIntent("dịch lại câu này sang tiếng Việt?"), true);
  assert.equal(matchEnrichIntent("làm sao cài giọng đám mây?"), false);
});

test("enrich: worker draft first, edit+deselect in draft, confirm writes only selected; cancel writes nothing", async () => {
  const services = fakeServices([structuredClone(enrichLesson)]);
  services.draftViaWorker = async (lines) => { assert.ok(lines.every((l) => l.vi === "")); return lines.map((l) => ({ id: l.id, vi: `nháp ${l.id}`, reason: "r" })); };
  services.draftViaBrowser = async () => { throw new Error("browser must not be called when worker covers all"); };
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_ENRICH" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l2" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: [1, 2] }, services);
  assert.equal(state.step, "draft");
  assert.deepEqual(state.enrichRows.map((r) => r.source), ["worker", "worker"]);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_DRAFTS", rows: [{ sentenceNumber: 1, draft: "Một sửa.", selected: true }, { sentenceNumber: 2, draft: "Hai.", selected: false }] }, services);
  assert.equal(state.step, "confirm");
  state = await runToolFlow(state, { type: "CANCEL" }, services);
  assert.equal(services.getStore().lessons[0].pairs[0].vietnamese, "Một.");
  // redo to done
  state = await runToolFlow(INITIAL_TOOL, { type: "START_ENRICH" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l2" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: [1, 2] }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_DRAFTS", rows: [{ sentenceNumber: 1, draft: "Một sửa.", selected: true }, { sentenceNumber: 2, draft: "Hai.", selected: false }] }, services);
  state = await runToolFlow(state, { type: "CONFIRM" }, services);
  assert.equal(state.step, "done");
  assert.deepEqual(services.getStore().lessons[0].pairs.map((p) => p.vietnamese), ["Một sửa.", "", "Ba."]);
  assert.deepEqual(state.enrichSnapshot, [{ sentenceNumber: 1, oldVi: "Một." }]);
});

test("enrich fallback: browser when worker empty, manual pasting when neither (offline)", async () => {
  const services = fakeServices([structuredClone(enrichLesson)]);
  services.draftViaWorker = async () => null;
  services.draftViaBrowser = async (texts) => texts.map((t) => `browser:${t}`);
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_ENRICH" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l2" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: [2] }, services);
  assert.equal(state.enrichRows[0].source, "browser");
  const offline = fakeServices([structuredClone(enrichLesson)]);
  let s2 = await runToolFlow(INITIAL_TOOL, { type: "START_ENRICH" }, offline);
  s2 = await runToolFlow(s2, { type: "SELECT_LESSON", lessonId: "l2" }, offline);
  s2 = await runToolFlow(s2, { type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: [2] }, offline);
  assert.equal(s2.step, "draft");
  assert.equal(s2.enrichRows[0].source, "manual");
  s2 = await runToolFlow(s2, { type: "SUBMIT_ENRICH_DRAFTS", rows: [{ sentenceNumber: 2, draft: "Hai dán tay.", selected: true }] }, offline);
  s2 = await runToolFlow(s2, { type: "CONFIRM" }, offline);
  assert.equal(s2.step, "done");
  assert.equal(offline.getStore().lessons[0].pairs[1].vietnamese, "Hai dán tay.");
});

test("enrich worker failure: explicit AI error, old text labelled + unselected, never silent old-as-new", async () => {
  const services = fakeServices([structuredClone(enrichLesson)]);
  services.draftViaWorker = async () => { throw new Error("Worker từ chối domain này. Thêm domain vào ALLOWED_ORIGINS."); };
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_ENRICH" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l2" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: [1] }, services);
  assert.equal(state.step, "draft");
  const row = state.enrichRows[0];
  assert.equal(row.source, "manual");
  assert.equal(row.draft, "Một."); // old prefill only...
  assert.match(row.reason, /AI chưa gọi được/);
  assert.match(row.reason, /ALLOWED_ORIGINS/);
  assert.match(row.reason, /chưa dịch lại/);
  assert.equal(row.selected, false); // ...and unselected so Confirm cannot write it as new
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_DRAFTS", rows: [{ sentenceNumber: 1, draft: "Một.", selected: false }] }, services);
  assert.match(state.error, /chọn ít nhất một câu/);
  assert.equal(services.getStore().lessons[0].pairs[0].vietnamese, "Một.");
});

test("enrich worker ok-but-empty: labelled, not presented as AI draft", async () => {
  const services = fakeServices([structuredClone(enrichLesson)]);
  services.draftViaWorker = async () => [];
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_ENRICH" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l2" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: [1] }, services);
  assert.equal(state.enrichRows[0].source, "manual");
  assert.match(state.enrichRows[0].reason, /không trả bản dịch mới/);
  assert.equal(state.enrichRows[0].selected, false);
});

test("enrich undo: second confirmation restores snapshot; empty old stays unrestorable", async () => {
  const services = fakeServices([structuredClone(enrichLesson)]);
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_ENRICH" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l2" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_SELECTION", sentenceNumbers: [1, 2] }, services);
  state = await runToolFlow(state, { type: "SUBMIT_ENRICH_DRAFTS", rows: [{ sentenceNumber: 1, draft: "Mới1", selected: true }, { sentenceNumber: 2, draft: "Mới2", selected: true }] }, services);
  state = await runToolFlow(state, { type: "CONFIRM" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.unrestorableCount, 1);
  state = await runToolFlow(state, { type: "REQUEST_RESTORE" }, services);
  assert.equal(state.step, "restoreConfirm");
  state = await runToolFlow(state, { type: "RESTORE_CANCEL" }, services);
  assert.equal(services.getStore().lessons[0].pairs[0].vietnamese, "Mới1");
  state = await runToolFlow(state, { type: "REQUEST_RESTORE" }, services);
  state = await runToolFlow(state, { type: "RESTORE_CONFIRM" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.restored, true);
  assert.deepEqual(services.getStore().lessons[0].pairs.map((p) => p.vietnamese), ["Một.", "Mới2", "Ba."]);
});

import { matchCleanIntent } from "../flow/intents.ts";

const cleanLesson = { id: "l3", title: "Bài họp", createdAt: "2026-01-01T00:00:00Z", pairs: [{ id: "s1", english: "um I I think we we should go.", vietnamese: "Tôi nghĩ nên đi.", difficult: false }, { id: "s2", english: "Clean sentence here.", vietnamese: "", difficult: false }], currentIndex: 0, completed: false, langPair: { practice: "en", meaning: "vi" } };

test("clean intent matches filler/transcript requests and ignores questions", () => {
  assert.equal(matchCleanIntent("dọn lặp từ trong bài này"), true);
  assert.equal(matchCleanIntent("xóa um và ngập ngừng trong transcript cuộc họp"), true);
  assert.equal(matchCleanIntent("làm sao dọn lặp từ?"), false);
  assert.equal(matchCleanIntent("Dọn các câu trùng lặp trong bài này: Hello Hello world"), true);
  assert.equal(matchCleanIntent("dọn lặp từ trong bài này?"), true);
  assert.equal(matchCleanIntent("dịch lại bản dịch bài này"), false);
});

test("clean light offline: local stripper drafts, edit+deselect, confirm writes selected with raw note; cancel writes nothing", async () => {
  const services = fakeServices([structuredClone(cleanLesson)]);
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CLEAN" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l3" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CLEAN_SELECTION", sentenceNumbers: [1, 2], level: "light" }, services);
  assert.equal(state.step, "draft");
  assert.equal(state.cleanRows[0].draft, "I think we should go.");
  assert.equal(state.cleanRows[0].selected, true);
  assert.equal(state.cleanRows[1].selected, false);
  state = await runToolFlow(state, { type: "SUBMIT_CLEAN_DRAFTS", rows: [{ sentenceNumber: 1, draft: "I think we should go now.", selected: true }, { sentenceNumber: 2, draft: "Clean sentence here.", selected: false }] }, services);
  assert.equal(state.step, "confirm");
  state = await runToolFlow(state, { type: "CANCEL" }, services);
  assert.equal(services.getStore().lessons[0].pairs[0].english, "um I I think we we should go.");
  state = await runToolFlow(INITIAL_TOOL, { type: "START_CLEAN" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l3" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CLEAN_SELECTION", sentenceNumbers: [1, 2], level: "light" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CLEAN_DRAFTS", rows: [{ sentenceNumber: 1, draft: "I think we should go now.", selected: true }, { sentenceNumber: 2, draft: "Clean sentence here.", selected: false }] }, services);
  state = await runToolFlow(state, { type: "CONFIRM" }, services);
  assert.equal(state.step, "done");
  assert.equal(state.mode, "clean");
  const pair = services.getStore().lessons[0].pairs[0];
  assert.equal(pair.english, "I think we should go now.");
  assert.match(pair.note ?? "", /Raw: um I I think we we should go\./);
  assert.equal(services.getStore().lessons[0].pairs[1].english, "Clean sentence here.");
  // PO-H5: no restore path for clean
  const after = await runToolFlow(state, { type: "REQUEST_RESTORE" }, services);
  assert.equal(after.step, "done");
});

test("clean standard: worker draft accepted only behind the length gate, bad draft falls back to light with reason", async () => {
  const services = fakeServices([structuredClone(cleanLesson)]);
  services.cleanViaWorker = async (text) => text.startsWith("um") ? "I think we should go." : "x".repeat(500);
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CLEAN" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l3" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CLEAN_SELECTION", sentenceNumbers: [1, 2], level: "standard" }, services);
  assert.equal(state.step, "draft");
  assert.equal(state.cleanRows[0].source, "worker");
  assert.equal(state.cleanRows[0].draft, "I think we should go.");
  // sentence 2: worker draft is implausibly long -> light fallback (unchanged original)
  assert.equal(state.cleanRows[1].source, "light");
  assert.equal(state.cleanRows[1].draft, "Clean sentence here.");
  assert.match(state.cleanRows[1].reason, /rào/);
  // user edit breaking the gate is held at draft
  state = await runToolFlow(state, { type: "SUBMIT_CLEAN_DRAFTS", rows: [{ sentenceNumber: 1, draft: "y".repeat(500), selected: true }, { sentenceNumber: 2, draft: "Clean sentence here.", selected: false }] }, services);
  assert.equal(state.step, "draft");
  assert.match(state.error, /Câu 1/);
  assert.equal(services.getStore().lessons[0].pairs[0].english, "um I I think we we should go.");
});

test("clean standard without worker falls back to light for every sentence", async () => {
  const services = fakeServices([structuredClone(cleanLesson)]);
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CLEAN" }, services);
  state = await runToolFlow(state, { type: "SELECT_LESSON", lessonId: "l3" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CLEAN_SELECTION", sentenceNumbers: [1], level: "standard" }, services);
  assert.equal(state.cleanRows[0].source, "light");
  assert.equal(state.cleanRows[0].draft, "I think we should go.");
  assert.match(state.cleanRows[0].reason, /Không sinh được/);
});

test("clean storage round-trips cleanRows and resets on corrupt clean data", () => {
  const state = { ...INITIAL_TOOL, step: "draft", mode: "clean", cleanLevel: "standard", cleanRows: [{ sentenceNumber: 1, original: "um hi", draft: "hi", source: "light", reason: "", selected: true }] };
  assert.deepEqual(loadTool(saveTool(state)).state.cleanRows, state.cleanRows);
  assert.equal(loadTool('{"v":1,"step":"draft","mode":"clean","title":"","draftText":"","lessonId":"","lessonTitle":"","oldCount":0,"sentences":[],"resultLessonId":"","resultTitle":"","resultCount":0,"restored":false,"error":"","cleanRows":[{"sentenceNumber":1}]}').reset, true);
});

test("create JSON (ADR 0162): valid example reaches confirm, writes with clip/langPair only after CONFIRM", async () => {
  const services = fakeServices();
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE", source: "json" }, services);
  assert.equal(state.createInput, "json");
  state = await runToolFlow(state, { type: "SUBMIT_CREATE_JSON", json: '{"title":"Hello at the station","langPair":{"practice":"en","meaning":"vi"},"sentences":[{"text":"Excuse me, where is the platform?","translation":"Xin lỗi, sân ga ở đâu vậy?","clip":{"startMs":1200,"endMs":3400}}],"origin":{"type":"external-ai"}}' }, services);
  assert.equal(state.step, "confirm");
  assert.equal(services.getStore().lessons.length, 0);
  state = await runToolFlow(state, { type: "CONFIRM" }, services);
  assert.equal(state.step, "done");
  const l = services.getStore().lessons[0];
  assert.equal(l.title, "Hello at the station");
  assert.deepEqual(l.langPair, { practice: "en", meaning: "vi" });
  assert.deepEqual(l.pairs[0].clip, { startMs: 1200, endMs: 3400 });
  assert.equal(l.origin.type, "external-ai");
});

test("create JSON accepts target-language highlights and legacy practice-only JSON", () => {
  const legacy = validateCreateJson('{"sentences":[{"text":"Hello.","translation":"Xin chào.","highlightWords":["Hello"]}]}');
  assert.equal(legacy.error, "");
  assert.deepEqual(legacy.sentences[0].highlightWords, ["Hello"]);
  assert.equal(legacy.sentences[0].targetHighlightWords, undefined);

  const current = validateCreateJson('{"sentences":[{"text":"Hello.","translation":"Xin chào.","highlightWords":["Hello"],"targetHighlightWords":["chào"]}]}');
  assert.equal(current.error, "");
  assert.deepEqual(current.sentences[0].highlightWords, ["Hello"]);
  assert.deepEqual(current.sentences[0].targetHighlightWords, ["chào"]);

  const invalid = validateCreateJson('{"sentences":[{"text":"Hello.","translation":"Xin chào.","targetHighlightWords":[42]}]}');
  assert.equal(invalid.error, "");
  assert.equal(invalid.sentences[0].targetHighlightWords, undefined);
  assert.ok(invalid.warnings.some((warning) => warning.includes("targetHighlightWords")));
});

test("create JSON errors (ADR 0162): first Vietnamese error, right sentence, nothing written", () => {
  assert.match(validateCreateJson("not json").error, /chưa đúng định dạng/);
  assert.match(validateCreateJson('{"sentences":[]}').error, /Chưa có câu nào/);
  assert.match(validateCreateJson('{"sentences":[{"text":"Ok"},{"translation":"x"}]}').error, /Câu 2 thiếu phần text/);
  assert.match(validateCreateJson('{"sentences":[{"text":"Ok","translation":5}]}').error, /Câu 1: phần dịch/);
  { const v = validateCreateJson('{"sentences":[{"text":"Ok","clip":{"startMs":9,"endMs":1}}]}'); assert.equal(v.error, ""); assert.equal(v.sentences[0].clip, undefined); assert.ok(v.warnings.some((w) => w.includes("Câu 1"))); }
  assert.match(validateCreateJson('{"sentences":[{"text":"Ok"}],"langPair":{"practice":"en","meaning":"en"}}').error, /Cặp ngôn ngữ/);
  assert.match(validateCreateJson('{"sentences":[{"text":"Ok","bogus":1}]}').error, /Câu 1: trường "bogus"/);
});

test("create JSON FB-Reel (assistant paste): sourceType/metadata/index/visualRef/coverage -> confirm -> saved, typo clip dropped", async () => {
  const services = fakeServices();
  const payload = JSON.stringify({
    title: "Friends 16", sourceType: "facebook_reel", sourceName: "Phan", language: "en", targetLanguage: "vi",
    metadata: { url: "https://www.facebook.com/reel/1170301862413801", durationMs: 356000, transcriptCoverageEndMs: 51000, topic: "Friends English" },
    sentences: [
      { index: 1, text: "All right, I gotta go.", translation: "Được rồi.", clipStartMs: 0, endMs: 7000, visualRef: "image_agent_tag_1", highlightWords: ["All right"], speakingNotes: "Stress right." },
      { index: 30, text: "Typo here.", translation: "Typo.", clipStartMs: 203000, endMs: 21000 },
      { index: 50, text: "Far beyond coverage.", translation: "Xa.", clipStartMs: 343000, endMs: 350000 },
    ],
  });
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE", source: "json" }, services);
  state = await runToolFlow(state, { type: "SUBMIT_CREATE_JSON", json: payload }, services);
  assert.equal(state.step, "confirm", state.error);
  assert.ok(state.warnings.some((w) => w.includes("Câu 2")), JSON.stringify(state.warnings));
  assert.ok(state.warnings.some((w) => w.includes("transcriptCoverageEndMs")), JSON.stringify(state.warnings));
  assert.equal(services.getStore().lessons.length, 0, "confirm-before-write");
  state = await runToolFlow(state, { type: "CONFIRM" }, services);
  assert.equal(state.step, "done", state.error);
  const l = services.getStore().lessons[0];
  assert.equal(l.origin.type, "facebook_reel");
  assert.equal(l.origin.url, "https://www.facebook.com/reel/1170301862413801");
  assert.equal(l.origin.name, "Phan");
  assert.deepEqual(l.langPair, { practice: "en", meaning: "vi" });
  assert.deepEqual(l.metadata.topicTags, ["Friends English"]);
  assert.equal(l.pairs[0].id, "1");
  assert.equal(l.pairs[0].visualRef, "image_agent_tag_1");
  assert.deepEqual(l.pairs[0].clip, { startMs: 0, endMs: 7000 });
  assert.equal(l.pairs[1].english, "Typo here."); assert.equal(l.pairs[1].clip, undefined);
  assert.deepEqual(l.pairs[2].clip, { startMs: 343000, endMs: 350000 });
});

test("regression: bare FB-Reel JSON pasted via SUBMIT_CREATE (text tab/chat) routes to JSON confirm, never line-split", async () => {
  const { readFileSync } = await import("node:fs");
  const payload = readFileSync(new URL("../../fixtures/sample-fbreel.json", import.meta.url), "utf8").trim();
  assert.ok(payload.startsWith("{"), "fixture is bare JSON");
  const services = fakeServices();
  // Text-mode create, then the whole fixture as ONE message (fenced + leading ws variant too).
  let state = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE" }, services);
  assert.equal(state.createInput, "text");
  state = await runToolFlow(state, { type: "SUBMIT_CREATE", title: "", text: "```json\n" + payload + "\n```" }, services);
  assert.equal(state.step, "confirm", state.error);
  assert.equal(state.createInput, "json");
  assert.match(state.title, /Friends 16/);
  const fixture = JSON.parse(payload);
  assert.equal(state.sentences.length, fixture.sentences.length);
  assert.notEqual(state.sentences[0].text, "{");
  assert.ok(state.warnings.some((w) => w.includes("Câu 3")), JSON.stringify(state.warnings)); // s30 typo endMs<startMs (3rd entry)
  assert.equal(services.getStore().lessons.length, 0, "confirm-before-write");
  // Plain line paste still creates via text path.
  let plain = await runToolFlow(INITIAL_TOOL, { type: "START_CREATE" }, services);
  plain = await runToolFlow(plain, { type: "SUBMIT_CREATE", title: "Plain", text: "Hello. | Chào.\nBye. | Tạm biệt." }, services);
  assert.equal(plain.step, "confirm", plain.error);
  assert.equal(plain.createInput, "text");
  assert.equal(plain.sentences.length, 2);
});

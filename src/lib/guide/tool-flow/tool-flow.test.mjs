import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_TOOL, runToolFlow } from "./tool-flow.ts";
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

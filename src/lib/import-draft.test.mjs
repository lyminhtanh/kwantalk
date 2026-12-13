import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ImportDraftStore, parseImportDraft, serializeImportDraft, stripSessionUrls,
  draftReadyForConfirmation, PREVIOUS_DRAFT_DISCARDED, IMPORT_DRAFT_STORAGE_KEY,
} from "./import-draft.ts";

function fakeStorage() {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}
const pair = (over = {}) => ({ id: "p1", english: "Hi.", vietnamese: "Chào.", difficult: false, ...over });

test("set/get roundtrip incl. persistence via storage", () => {
  const storage = fakeStorage();
  const s = new ImportDraftStore({ storage, makeId: () => "draft-1", now: () => "2026-12-13T00:00:00.000Z" });
  const { draft, previousDiscarded } = s.set({ pairs: [pair()], warnings: ["w"], source: { title: "T" } });
  assert.equal(previousDiscarded, false);
  assert.equal(draft.draftId, "draft-1");
  assert.equal(s.get().pairs[0].english, "Hi.");
  const s2 = new ImportDraftStore({ storage });
  assert.equal(s2.load().draftId, "draft-1");
  assert.equal(s2.get().source.title, "T");
});

test("replace warns previous discarded and never duplicates", () => {
  const s = new ImportDraftStore({ storage: fakeStorage() });
  s.set({ pairs: [pair()] });
  const r = s.set({ pairs: [pair({ id: "p2" })] });
  assert.equal(r.previousDiscarded, true);
  assert.ok(r.warnings.includes(PREVIOUS_DRAFT_DISCARDED));
  assert.equal(s.get().pairs.length, 1);
  assert.equal(s.get().pairs[0].id, "p2");
});

test("clear empties memory and storage", () => {
  const storage = fakeStorage();
  const s = new ImportDraftStore({ storage });
  s.set({ pairs: [pair()] });
  s.clear();
  assert.equal(s.get(), null);
  assert.equal(storage.getItem(IMPORT_DRAFT_STORAGE_KEY), null);
  assert.equal(s.load(), null);
});

test("corrupt/missing storage -> safe empty, no throw", () => {
  const storage = fakeStorage();
  storage.setItem(IMPORT_DRAFT_STORAGE_KEY, "{not json");
  const s = new ImportDraftStore({ storage });
  assert.equal(s.load(), null);
  assert.equal(s.get(), null);
  storage.setItem(IMPORT_DRAFT_STORAGE_KEY, JSON.stringify({ nope: 1 }));
  assert.equal(s.load(), null);
  assert.equal(parseImportDraft(""), null);
  assert.equal(parseImportDraft(null), null);
  // throwing storage also safe
  const bad = new ImportDraftStore({ storage: { getItem: () => { throw new Error("x"); }, setItem: () => {}, removeItem: () => {} } });
  assert.equal(bad.load(), null);
});

test("blobUrl/objectUrl stripped on serialize and storage, kept in memory", () => {
  const storage = fakeStorage();
  const s = new ImportDraftStore({ storage });
  const { draft } = s.set({ pairs: [pair({ blobUrl: "blob:x", audio: { blobUrl: "blob:y", objectUrl: "blob:z", status: "recorded" } })] });
  assert.equal(draft.pairs[0].blobUrl, "blob:x"); // in-memory session value kept
  const raw = storage.getItem(IMPORT_DRAFT_STORAGE_KEY);
  assert.ok(!raw.includes("blob:"));
  assert.ok(!serializeImportDraft(draft).includes("blobUrl"));
  assert.equal(stripSessionUrls({ a: [{ blobUrl: "blob:q", keep: 1 }] }).a[0].keep, 1);
});

test("adapter signature for B3 integration (ADR 0163 decision 5)", () => {
  const s = new ImportDraftStore({ storage: fakeStorage(), makeId: () => "d9" });
  const out = draftReadyForConfirmation(s.set({ pairs: [pair(), pair({ id: "p2" })], warnings: ["warn"] }));
  assert.deepEqual(out, { status: "draft_ready_for_confirmation", draftId: "d9", sentenceCount: 2, warnings: ["warn"], nextAction: "confirm_import_then_record_tab_audio" });
});

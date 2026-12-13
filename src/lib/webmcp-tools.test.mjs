import assert from "node:assert/strict";
import { test } from "node:test";
import { buildWebMcpTools, registerWebMcpTools, WEBMCP_CANCELLED } from "./webmcp-tools.ts";
import { ImportDraftStore } from "./import-draft.ts";

const NOW = "2026-12-12T00:00:00.000Z";

function fakeStore(initial = []) {
  let store = { version: 1, lessons: initial };
  let n = 0;
  return {
    ports: {
      getStore: () => store,
      setStore: (updater) => { store = updater(store); },
      makeId: () => `id-${++n}`,
      now: () => NOW,
    },
    get store() { return store; },
  };
}

const lesson = {
  id: "l1", title: "Bài cũ", createdAt: NOW, currentIndex: 0, completed: false,
  pairs: [{ id: "p1", english: "Old.", vietnamese: "Cũ.", difficult: false }],
};

const tool = (tools, name) => tools.find((t) => t.name === name);
function fakeDraftStore() {
  const mem = new Map(); let n = 0;
  const store = new ImportDraftStore({ storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k,v)=>mem.set(k,v), removeItem:(k)=>mem.delete(k) }, makeId: () => `draft-${++n}`, now: () => NOW });
  return store;
}

test("registers 4 tools with the shared annotations; enrich mentions styleHint only as guidance", () => {
  const fake = fakeStore([lesson]);
  const tools = buildWebMcpTools(fake.ports, async () => true);
  assert.deepEqual(tools.map((t) => t.name), [
    "import_lesson_from_external_source",
    "enrich_lesson_translations",
    "resegment_lesson_sentences",
    "clean_repetitions_and_speech",
  ]);
  for (const t of tools) {
    assert.deepEqual(t.annotations, { readOnlyHint: false, consequentialHint: true, untrustedContentHint: true });
  }
  assert.match(tool(tools, "enrich_lesson_translations").description, /styleHint/);
  assert.equal("styleHint" in tool(tools, "enrich_lesson_translations").inputSchema.properties, false);
});

test("confirmed import stages a draft (B3) and does not persist a lesson", async () => {
  const fake = fakeStore([lesson]);
  const drafts = fakeDraftStore();
  const seen = [];
  const tools = buildWebMcpTools(fake.ports, async (summary) => { seen.push(summary); return true; }, drafts);
  const created = await tool(tools, "import_lesson_from_external_source").execute({ title: "Bài mới", sentences: [{ text: "Hi." }] });
  assert.equal(created.status, "draft_ready_for_confirmation");
  assert.equal(created.draftId, "draft-1");
  assert.equal(created.sentenceCount, 1);
  assert.equal(created.nextAction, "confirm_import_then_record_tab_audio");
  assert.ok(Array.isArray(created.warnings));
  assert.equal(fake.store.lessons.length, 1);
  assert.equal(drafts.get().pairs[0].english, "Hi.");
  assert.match(seen[0].detail, /will load into \/import/);
  // second call replaces + warns discarded
  const second = await tool(tools, "import_lesson_from_external_source").execute({ title: "Bài hai", sentences: [{ text: "Two." }, { text: "Three.", translation: "Ba." }] });
  assert.equal(second.status, "draft_ready_for_confirmation");
  assert.ok(second.warnings.some((w) => /previous draft discarded/.test(w)));
  assert.equal(fake.store.lessons.length, 1);
  assert.equal(drafts.get().pairs.length, 2);
  const enriched = await tool(tools, "enrich_lesson_translations").execute({
    lessonId: "l1", updates: [{ sentenceNumber: 1, translation: "Mới." }],
  });
  assert.equal(enriched.ok, true);
  assert.equal(fake.store.lessons[0].pairs[0].vietnamese, "Mới.");
  assert.match(seen[2].detail, /Bài cũ/);
});

test("declined confirmation writes nothing and returns the cancelled result", async () => {
  const fake = fakeStore([lesson]);
  const tools = buildWebMcpTools(fake.ports, async () => false, fakeDraftStore());
  for (const [name, input] of [
    ["import_lesson_from_external_source", { sentences: [{ text: "Hi." }] }],
    ["enrich_lesson_translations", { lessonId: "l1", updates: [{ sentenceNumber: 1, translation: "X." }] }],
    ["resegment_lesson_sentences", { lessonId: "l1", sentences: [{ text: "Y." }] }],
    ["clean_repetitions_and_speech", { lessonId: "l1", cleanedSentences: [{ sentenceNumber: 1, cleanedText: "Old." }] }],
  ]) {
    const before = structuredClone(fake.store);
    const result = await tool(tools, name).execute(input);
    assert.deepEqual(result, { ok: false, error: WEBMCP_CANCELLED }, name);
    assert.deepEqual(fake.store, before, name);
  }
});

test("no modelContext: supported=false, nothing registered, no crash", async () => {
  const fake = fakeStore();
  const registration = await registerWebMcpTools({ modelContext: undefined, ports: fake.ports, confirm: async () => true });
  assert.equal(registration.supported, false);
  registration.abort();
});

test("registers all tools under one signal; abort unregisters", async () => {
  const fake = fakeStore();
  const registered = [];
  const modelContext = {
    registerTool: async (tool, options) => { registered.push({ name: tool.name, signal: options?.signal }); },
  };
  const registration = await registerWebMcpTools({ modelContext, ports: fake.ports, confirm: async () => true });
  assert.equal(registration.supported, true);
  assert.equal(registered.length, 4);
  assert.ok(registered.every((r) => r.signal instanceof AbortSignal && r.signal === registered[0].signal));
  assert.equal(registered[0].signal.aborted, false);
  registration.abort();
  assert.equal(registered[0].signal.aborted, true);
});

test("WebMCP schema advertises BWF alias/provenance fields", () => {
  const fake = fakeStore();
  const tools = buildWebMcpTools(fake.ports, async () => true, fakeDraftStore());
  const schema = tool(tools, "import_lesson_from_external_source").inputSchema;
  const sentProps = schema.properties.sentences.items.properties;
  for (const k of ["endMs","startMs","clipStartMs","clipEndMs","id","highlightWords","speakingNotes"]) assert.ok(sentProps[k], k);
  for (const k of ["sourceName","sourceUrl","sourceType","language","targetLanguage","metadata","durationMs"]) assert.ok(schema.properties[k], k);
  assert.ok(schema.properties.metadata.properties.channelOrAuthor);
  assert.ok(schema.properties.metadata.properties.recordingGuide);
  assert.ok(schema.properties.origin.properties.name);
});

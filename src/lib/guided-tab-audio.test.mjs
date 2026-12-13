import assert from "node:assert/strict";
import { test } from "node:test";
import { GuidedTabAudioSession, planMergedClips, encodeWav, mergePerSentenceBlobs } from "./guided-tab-audio.ts";
import { ImportDraftStore, setDraftSentenceAudioTrim, focusDraftSentence } from "./import-draft.ts";

const blob = (s) => new Blob([s], { type: "audio/webm" });

test("guided session: cancel/failed take keeps prior clips, current sentence unchanged", () => {
  const s = new GuidedTabAudioSession(3);
  assert.equal(s.focus(1), true);
  s.record(1, blob("a"), 1200);
  // simulate cancel on sentence 1 re-record: no record() call -> prior take survives
  assert.equal(s.get(1).blob.size, 1);
  assert.equal(s.has(0), false);
  // failed capture for sentence 2 records nothing
  assert.equal(s.nextUnrecorded(1), 2);
  assert.equal(s.focus(9), false);
  assert.equal(s.focus(2), true);
  s.record(2, blob("bb"), 800);
  assert.equal(s.size, 2);
  assert.deepEqual(planMergedClips(s.entries()), new Map([[1, { startMs: 0, endMs: 1200 }], [2, { startMs: 1200, endMs: 2000 }]]));
});

test("encodeWav produces a valid RIFF/WAVE header", async () => {
  const wav = encodeWav([new Float32Array([0, 0.5, -0.5, 1])], 8000);
  const head = new TextDecoder().decode(new Uint8Array(await wav.arrayBuffer()).subarray(0, 12));
  assert.match(head, /RIFF....WAVE/);
  assert.equal(wav.size, 44 + 4 * 2);
});

test("mergePerSentenceBlobs without WebAudio fails explicitly (no fake merge)", async () => {
  await assert.rejects(() => mergePerSentenceBlobs([{ blob: blob("x") }]), /WebAudio is not available|merge-unavailable/);
});

test("draft trim: re-record resets verified, others untouched, no-draft error", () => {
  const mem = new Map(); let n = 0;
  const store = new ImportDraftStore({ storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }, makeId: () => `d${++n}` });
  assert.match(setDraftSentenceAudioTrim(store, { sentenceIndex: 0, trimStartMs: 0 }).error, /no import draft/);
  assert.match(focusDraftSentence(store, 0).error, /no import draft/);
  store.set({ pairs: [
    { id: "a", english: "One.", vietnamese: "", difficult: false, audio: { status: "verified", trimStartMs: 0, trimEndMs: 500 } },
    { id: "b", english: "Two.", vietnamese: "", difficult: false },
  ] });
  const other = structuredClone(store.get().pairs[1]);
  const r = setDraftSentenceAudioTrim(store, { sentenceIndex: 0, trimStartMs: 50, trimEndMs: 600 });
  assert.equal(r.audio.status, "recorded");
  assert.deepEqual(store.get().pairs[1], other);
  assert.match(setDraftSentenceAudioTrim(store, { sentenceIndex: 5 }).error, /out of bounds/);
});

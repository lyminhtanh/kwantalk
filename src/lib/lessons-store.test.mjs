import assert from "node:assert/strict";
import { test } from "node:test";
import { loadLessonStore, saveLessonStore } from "./lessons-store.ts";

const lesson = (id, title, pairs = 1) => ({
  id,
  title,
  createdAt: "2026-01-01T00:00:00.000Z",
  pairs: Array.from({ length: pairs }, (_, i) => ({ id: `${id}-p${i}`, english: `Hello ${i}. ${"vocabulary ".repeat(30)}`, vietnamese: "Xin chào.", difficult: false })),
  currentIndex: 0,
  completed: false,
});

function fakeDeps({ idb, legacy, pending, failIdbWrite = false, failLegacyWrite = false } = {}) {
  const state = { idb, legacy: legacy === undefined ? null : JSON.stringify(legacy), removedLegacy: false, pending: pending === undefined ? null : JSON.stringify(pending) };
  return {
    state,
    deps: {
      readIdb: async () => state.idb,
      writeIdb: async (store) => {
        if (failIdbWrite) throw new DOMException("quota exceeded", "QuotaExceededError");
        state.idb = store;
      },
      readLegacy: () => state.legacy,
      writeLegacy: (value) => {
        if (failLegacyWrite) throw new DOMException("quota exceeded", "QuotaExceededError");
        state.legacy = value;
      },
      removeLegacy: () => {
        state.removedLegacy = true;
        state.legacy = null;
      },
      readPending: () => state.pending,
      clearPending: () => { state.pending = null; },
    },
  };
}

test("migration: legacy localStorage store is written to IndexedDB, then the legacy key is removed", async () => {
  const legacy = { version: 1, lessons: [lesson("a", "A"), lesson("b", "B")] };
  const { state, deps } = fakeDeps({ legacy });
  const loaded = await loadLessonStore(deps);
  assert.equal(loaded.migrated, true);
  assert.equal(loaded.migrationFailed, false);
  assert.deepEqual(loaded.store, legacy);
  assert.deepEqual(state.idb, legacy);
  assert.equal(state.legacy, null);
  assert.equal(state.removedLegacy, true);
});

test("migration failure (IndexedDB quota) keeps the legacy copy untouched and still returns it", async () => {
  const legacy = { version: 1, lessons: [lesson("a", "A")] };
  const { state, deps } = fakeDeps({ legacy, failIdbWrite: true });
  const loaded = await loadLessonStore(deps);
  assert.equal(loaded.migrated, false);
  assert.equal(loaded.migrationFailed, true);
  assert.deepEqual(loaded.store, legacy);
  assert.equal(state.legacy, JSON.stringify(legacy)); // untouched
  assert.equal(state.removedLegacy, false);
});

test("IndexedDB copy wins over a stale legacy copy and does not migrate", async () => {
  const idb = { version: 1, lessons: [lesson("new", "New")] };
  const legacy = { version: 1, lessons: [lesson("old", "Old")] };
  const { state, deps } = fakeDeps({ idb, legacy });
  const loaded = await loadLessonStore(deps);
  assert.deepEqual(loaded.store, idb);
  assert.equal(loaded.migrated, false);
  assert.equal(state.removedLegacy, false);
});

test("invalid legacy data is reported, not migrated or deleted", async () => {
  const { state, deps } = fakeDeps({ legacy: { version: 9, lessons: [] } });
  const loaded = await loadLessonStore(deps);
  assert.equal(loaded.store, null);
  assert.equal(loaded.invalid, true);
  assert.equal(state.idb, undefined);
  assert.notEqual(state.legacy, null);
});

test("empty storage loads as no store", async () => {
  const { deps } = fakeDeps();
  const loaded = await loadLessonStore(deps);
  assert.deepEqual(loaded, { store: null, invalid: false, migrated: false, migrationFailed: false });
});

test("large library migrates intact (well past the localStorage quota would have held)", async () => {
  const lessons = Array.from({ length: 500 }, (_, i) => lesson(`l${i}`, `Lesson ${i}`, 20));
  const legacy = { version: 1, lessons };
  const { state, deps } = fakeDeps({ legacy });
  assert.ok(JSON.stringify(legacy).length > 1_000_000);
  const loaded = await loadLessonStore(deps);
  assert.equal(loaded.store.lessons.length, 500);
  assert.deepEqual(state.idb, legacy);
  assert.equal(state.legacy, null);
});

test("save: IndexedDB write succeeds and clears any legacy copy", async () => {
  const { state, deps } = fakeDeps({ legacy: { version: 1, lessons: [] } });
  await saveLessonStore({ version: 1, lessons: [lesson("a", "A")] }, deps);
  assert.equal(state.idb.lessons[0].id, "a");
  assert.equal(state.legacy, null);
});

test("save: IndexedDB quota failure falls back to the legacy key instead of losing the library", async () => {
  const store = { version: 1, lessons: [lesson("a", "A")] };
  const { state, deps } = fakeDeps({ failIdbWrite: true });
  await saveLessonStore(store, deps);
  assert.deepEqual(JSON.parse(state.legacy), store);
});

test("pending unload stash wins over IndexedDB when IDB still equals its base, is written back, and is cleared (ADR 0064)", async () => {
  const idb = { version: 1, lessons: [lesson("old", "Old")] };
  const pendingStore = { version: 1, lessons: [lesson("new", "New")] };
  const { state, deps } = fakeDeps({ idb, pending: { store: pendingStore, base: idb } });
  const loaded = await loadLessonStore(deps);
  assert.deepEqual(loaded.store, pendingStore);
  assert.deepEqual(state.idb, pendingStore);
  assert.equal(state.pending, null);
});

test("pending stash is dropped when IndexedDB moved past its base (external writer wins, ADR 0064)", async () => {
  const base = { version: 1, lessons: [lesson("old", "Old")] };
  const idb = { version: 1, lessons: [lesson("external", "External")] };
  const { state, deps } = fakeDeps({ idb, pending: { store: { version: 1, lessons: [lesson("stale", "Stale")] }, base } });
  const loaded = await loadLessonStore(deps);
  assert.deepEqual(loaded.store, idb);
  assert.deepEqual(state.idb, idb);
  assert.equal(state.pending, null);
});

test("save: a successful IndexedDB write clears any stale pending stash", async () => {
  const { state, deps } = fakeDeps({ pending: { store: { version: 1, lessons: [] }, base: null } });
  await saveLessonStore({ version: 1, lessons: [lesson("a", "A")] }, deps);
  assert.equal(state.pending, null);
});

test("save: throws only when both IndexedDB and the fallback write fail", async () => {
  const { deps } = fakeDeps({ failIdbWrite: true, failLegacyWrite: true });
  await assert.rejects(() => saveLessonStore({ version: 1, lessons: [] }, deps));
});

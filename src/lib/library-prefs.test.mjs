import assert from "node:assert/strict";
import { test } from "node:test";
import { LIBRARY_PREFS_DEFAULTS, readLibraryPrefs, writeLibraryPrefs } from "./library-prefs.ts";

// ADR 0083: Thư viện filter/sort prefs — defaults on first visit, partial
// writes merge, invalid stored values fall back to the defaults.
test("library prefs: defaults, merge-on-write, invalid values sanitised (ADR 0083)", () => {
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  globalThis.window = { dispatchEvent() {} };
  try {
    assert.deepEqual(readLibraryPrefs(), LIBRARY_PREFS_DEFAULTS);
    writeLibraryPrefs({ completedOnly: true, sortKey: "title" });
    assert.deepEqual(readLibraryPrefs(), { ...LIBRARY_PREFS_DEFAULTS, completedOnly: true, sortKey: "title" });
    writeLibraryPrefs({ query: "Agile", sourceFilter: "in-progress", difficultOnly: true, downloadedOnly: true });
    assert.deepEqual(readLibraryPrefs(), { query: "Agile", sourceFilter: "in-progress", completedOnly: true, downloadedOnly: true, difficultOnly: true, sortKey: "title" });
    writeLibraryPrefs({ completedOnly: false });
    assert.equal(readLibraryPrefs().completedOnly, false);
    assert.equal(readLibraryPrefs().sortKey, "title");

    store["kwankii.library.v1"] = JSON.stringify({ query: 42, sourceFilter: "bogus", sortKey: "bogus", completedOnly: "yes", downloadedOnly: "yes" });
    assert.deepEqual(readLibraryPrefs(), LIBRARY_PREFS_DEFAULTS);

    store["kwankii.library.v1"] = "{not json";
    assert.deepEqual(readLibraryPrefs(), LIBRARY_PREFS_DEFAULTS);
  } finally { delete globalThis.localStorage; delete globalThis.window; }
});

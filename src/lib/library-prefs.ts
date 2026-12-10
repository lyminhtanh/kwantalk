const PREFS_KEY = "kwankii.library.v1";
export const LIBRARY_PREFS_EVENT = "kwankii:library-preferences";

// ADR 0083: the Thư viện filter/sort choices (search text, source pill,
// completed-only, downloaded-only, has-difficult, sort) persist on this device across visits,
// mirroring the Lịch ôn prefs (ADR 0079). Absent/invalid fields fall back to
// the historical defaults, so a first visit looks exactly as before. The
// vault (language-pair) selection already persists via vault prefs and is
// deliberately not duplicated here.
export type LibrarySourceFilter = "all" | "recording" | "in-progress";
export type LibrarySortKey = "saved" | "newest" | "oldest" | "title";

export type LibraryPrefs = {
  query: string;
  sourceFilter: LibrarySourceFilter;
  completedOnly: boolean;
  downloadedOnly: boolean;
  difficultOnly: boolean;
  sortKey: LibrarySortKey;
};

export const LIBRARY_PREFS_DEFAULTS: LibraryPrefs = {
  query: "",
  sourceFilter: "all",
  completedOnly: false,
  downloadedOnly: false,
  difficultOnly: false,
  sortKey: "saved",
};

const SOURCE_FILTERS: readonly LibrarySourceFilter[] = ["all", "recording", "in-progress"];
const SORT_KEYS: readonly LibrarySortKey[] = ["saved", "newest", "oldest", "title"];

export const readLibraryPrefs = (): LibraryPrefs => {
  try {
    const value = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<LibraryPrefs> | null;
    return {
      query: typeof value?.query === "string" ? value.query : LIBRARY_PREFS_DEFAULTS.query,
      sourceFilter: SOURCE_FILTERS.includes(value?.sourceFilter as LibrarySourceFilter) ? (value!.sourceFilter as LibrarySourceFilter) : LIBRARY_PREFS_DEFAULTS.sourceFilter,
      completedOnly: value?.completedOnly === true,
      downloadedOnly: value?.downloadedOnly === true,
      difficultOnly: value?.difficultOnly === true,
      sortKey: SORT_KEYS.includes(value?.sortKey as LibrarySortKey) ? (value!.sortKey as LibrarySortKey) : LIBRARY_PREFS_DEFAULTS.sortKey,
    };
  } catch (error) {
    console.error("Could not read library settings", error);
    return { ...LIBRARY_PREFS_DEFAULTS };
  }
};

// ADR 0086: "Xem tất cả" removes the remembered prefs entirely, so the next
// visit also opens unfiltered (writing defaults would revive the notice's
// "filtered" state only via fields, but dropping the key is the honest reset).
export function clearLibraryPrefs(): void {
  try {
    localStorage.removeItem(PREFS_KEY);
    window.dispatchEvent(new Event(LIBRARY_PREFS_EVENT));
  } catch (error) {
    console.error("Could not clear library settings", error);
  }
}

export function writeLibraryPrefs(value: Partial<LibraryPrefs>): void {
  try {
    // Merge so changing one control never clobbers the others.
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readLibraryPrefs(), ...value }));
    window.dispatchEvent(new Event(LIBRARY_PREFS_EVENT));
  } catch (error) {
    console.error("Could not save library settings", error);
  }
}

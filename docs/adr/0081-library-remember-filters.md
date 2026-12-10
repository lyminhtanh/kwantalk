# 0081 — Thư viện remembers filter/sort choices across visits

Context: the library page (`/my-lessons`) kept `query`, `sourceFilter`, `completedOnly`, `difficultOnly`, and `sortKey` in plain `useState`, so every visit reset them. With hundreds of lessons, a long-term user who habitually opens "chưa hoàn thành / có câu khó / sắp xếp theo tên" had to re-filter from scratch each time (long-term-user PO, điểm 1). Lịch ôn already solved the same shape for its expanded choice (ADR 0079, PR #119); this applies the same mechanism to Thư viện.

## Decision

1. **Storage:** a dedicated prefs object `kwankii.library.v1` in `src/lib/library-prefs.ts` — separate from the schedule key because the two pages' choices are unrelated and evolve independently; keyed and shaped like `kwankii.schedule.v1`.
2. **Persisted choices:** search text (`query`), source pill (`all`/`recording`/`in-progress`), `completedOnly`, `difficultOnly`, and `sortKey`. Every control change writes immediately (partial, merged over stored prefs so no field ever clobbers another), and `clearFilters()` persists the reset state too.
3. **Default:** absent or invalid stored values fall back field-by-field to the historical defaults (empty search, `all`, both toggles off, `saved` order) — first visit is unchanged.
4. **Restore timing:** prefs are applied in a mount effect (like the vault selection), before the list is interacted with; the search box receives the restored `query` and the debounced filter follows. Stored search text is restored as ordinary state, so it stays editable/clearable.
5. **Vault selection is not duplicated:** the language-pair (vault) filter already persists via vault prefs (`readVaultSelected`/`writeVaultSelected`) and keeps working as before.
6. **Scope:** render batch ("hiển thị thêm" paging) stays session-local and resets per filter key, as before.

## Out of scope

Tag-filter as a separate persisted field (it writes through the search text); persisting scroll position or expanded cards; a settings toggle for the default; cross-device sync of these prefs.

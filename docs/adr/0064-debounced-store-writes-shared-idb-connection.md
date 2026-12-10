# 0064 — Debounced store writes (400 ms) + one shared IndexedDB connection

Status: accepted (2026-12-10)

Context: Editing a sentence on the library page changes the whole store on every
keystroke (`editPair` → `patchLesson` in `providers.tsx`), and the persist effect
wrote the entire store to IndexedDB on every change — one full serialize + write of
the whole library per key, each preceded by opening and followed by closing the
database (`lessons-store.ts` `run()`). Typing 100 characters meant 100 whole-library
writes (perf investigation, 2026-12-10, item 3 — the last "CHƯA ĐẠT" threshold).
The IndexedDB move (ADR 0021) fixed quota/synchronicity, not per-keystroke cost.

Decision:

- Persist effect in `providers.tsx` schedules writes through
  `createDebouncedSaver` (`src/lib/debounced-store-save.ts`, trailing edge, 400 ms):
  only the latest store value is kept, the timer resets per keystroke, so a typing
  burst collapses to one write. No schema, data, or sync behavior change.
- `flush()` writes any pending value immediately and runs on provider unmount and
  on `pagehide`.
- `lessons-store.ts` caches one shared `open()` promise instead of open/close per
  operation. The cache is dropped on connection close, on `versionchange` (another
  tab upgrading — the handler closes our handle so the upgrade is not blocked), and
  on open error/blocked, so the next operation reopens.

Trade-off (accepted, narrowed after e2e caught it): a tab closed/reloaded *within*
the 400 ms window must not lose the last edit, and an IndexedDB transaction started
at `pagehide` is NOT reliable — Playwright reload-after-edit proved Chrome aborts
it. So `pagehide` flushes via `stashPendingStore`: one synchronous localStorage
write of the pending store, once per unload (never per keystroke). On next load the
stash wins over IndexedDB, is written back there, and cleared
(`kwankii.lessons.pending.v1`). Residual risks: the synchronous write itself can
fail on quota (then only the async best effort remains), and in multi-tab use a
stash from a closing tab can overwrite a sibling tab's newer IndexedDB state on
next load — the whole-store last-writer-wins model already had that shape. In-app
unmount still flushes async to IndexedDB directly.

Consequences: per-keystroke cost drops from O(whole library × writes) to O(1) React
state updates plus one coalesced write per pause ≥400 ms. Saving is still
whole-store per flush, so a very large library still pays one full write per burst —
bounded by burst count, not keystroke count. A held-open connection means a future
schema upgrade must handle `versionchange` (already wired) and `onblocked`.

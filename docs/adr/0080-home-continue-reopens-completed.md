# 0080 — Home Continue reopens the most recently listened completed Bài

Status: accepted (2026-12-10)

Amends: ADR 0052 (continue CTA), ADR 0066 (last-listened Home selection)

Context: A long-term-user walk (2026-12-10, point 2) found `resumeLesson`
required `!completed && currentIndex > 0`, so a Bài already listened to the
end — exactly the familiar Bài a long-term user reopens often — never
appeared in the Home "Tiếp tục" card, even when it was the most recently
listened own Bài.

Decision:

- Home Continue selection keeps its order and semantics: an in-progress Bài
  (`currentIndex > 0`, not completed, most recently listened first per
  ADR 0066) still wins. Only when no Bài is in progress does the card fall
  back to the most recently listened completed Bài — and only a completed
  Bài carrying `lastListenedAt` qualifies, so a legacy completed Bài with no
  listening history stays out (unchanged behaviour, no backfill).
- Opening it reuses the existing resume mechanism unchanged: `playLesson`
  already restarts a completed Bài from Câu 1 (`providers.tsx`), the same
  "Phát lại" behaviour as the Thư viện card. No new playback path.
- For a completed Bài the card shows full progress (Câu n/n, bar 100%):
  `currentIndex` resets to 0 on completion, so showing it would read Câu 1/n
  for a finished Bài.
- Recent-list ordering (`byLastListenedDesc`, top 3) is untouched.

Consequences: the last completed-and-listened Bài gets the same one-tap
reopen shortcut mid-lesson Bài already had; in-progress Bài keep priority,
so existing Continue/recent behaviour and tests are unchanged. Playwright
`home-onboarding.spec.ts` covers: completed-only library with
`lastListenedAt` shows Continue at n/n and opens the player; the existing
completed-without-`lastListenedAt` case still hides it.

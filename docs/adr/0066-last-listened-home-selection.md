# 0066 — Lesson last-listened time drives Home resume/recent selection

Status: accepted (2026-12-10)

Amends: ADR 0063 (Home priority order), ADR 0052 (continue CTA)

Context: A long-term-user walk (2026-12-10, point 2) found Home had no
"recently listened" signal: `Lesson` carried no updated/last-listened time, so
resume and recent cards were picked by reversing store order (newest saved
first). Adding a new Bài buried an older half-finished Bài the user was
mid-way through, even if they had listened to it yesterday.

Decision:

- `Lesson.lastListenedAt?: string` (ISO, like `createdAt`), optional and
  absent on older stores and never-listened Bài. Validated in `isLesson`:
  absent, or a non-empty string with a finite `Date.parse`; anything else
  rejects the store exactly like other malformed optional fields.
- Written in `providers.tsx` when a lesson-path playback starts
  (`playPairs` kind `"lesson"`), when a sentence is graded during playback,
  and at lesson completion. Fresh copies (`duplicateLesson`) omit it.
- Home selection only (ADR 0063 block priority unchanged): `resumeLesson`
  (in-progress Bài) and the recent list (top 3) are chosen by
  `byLastListenedDesc` — with timestamp first by time descending; Bài without
  the field keep the previous reversed-store-order behaviour, so a legacy
  library shows exactly what it showed before and each Bài self-fills the
  field on first listen (no migration/backfill).
- Sync: `lastListenedAt` is a progress field (`lesson:lastListenedAt` in
  `progressValues`, applied per-field LWW in `mergeLessonRevisions`, bogus
  values ignored), excluded from `lessonContent` like `currentIndex`/
  `published`. Old sync payloads without the field merge unchanged; old
  clients receiving the new progress field ignore the unknown key.
  Backup/import ride on `isLessonStore` + spread in `mergeImport`, so the
  field round-trips and missing-field backups still load.

Consequences: the mid-lesson Bài listened to most recently is the resume
target even when newer Bài exist; recent cards order by actual listening.
Playwright `home-onboarding.spec.ts` seeds Bài where store order and
`lastListenedAt` disagree and asserts the listened-most-recently Bài wins
both the continue card and recent ordering.

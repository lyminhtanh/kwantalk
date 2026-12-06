# Pimsleur logic and timeline data

Research for a Timeline feature: what the Pimsleur method prescribes, what Kwankii implements today, and which learning events already carry timestamps a timeline can draw. Code citations point into this app at the `main` merge for PR #40 work; web citations are Pimsleur's own pages.

## 1. The Pimsleur method, from Pimsleur

- **Graduated Interval Recall**: new items are recalled at gradually increasing intervals, moving them from short-term to long-term memory; reviews happen just before forgetting, from a minute later up to days and weeks. ([The Pimsleur Method](https://www.pimsleur.com/the-pimsleur-method/), [Graduated interval recall article](https://www.pimsleur.com/blog/why-graduated-interval-recall-is-the-key-to-mastering-a-new-language/))
- **Principle of Anticipation**: the course asks, pauses for the learner's spoken response, then reinforces the correct answer; recalling freely, not recognising, is the point. ([The Pimsleur Method](https://www.pimsleur.com/the-pimsleur-method/))
- **Core vocabulary**: a limited, useful set first, added gradually in conversation context rather than as a big word list. ([The Pimsleur Method](https://www.pimsleur.com/the-pimsleur-method/))
- **Daily structured lessons**: about 30 minutes a day, in order, with practice of earlier material built into each lesson. ([Pimsleur FAQ](https://www.pimsleur.com/pimsleur-faq/))

## 2. Kwankii today

- A practice pass (Lượt luyện) runs in one of two orders: meaning language first (hear it, pause, hear the practice model twice), or practice first (hear it, pause, reveal both lines). The steps are built by `stepsForPair` in `src/lib/lessons.ts`, and the speaking pause length comes from `pauseMs` (1.8s + 0.5s per word, scaled by the Ngắn/Vừa/Dài preset).
- During the speaking pause the player stage can show the prompt text just heard (the `Hiện chữ` toggle, default on). The reveal then shows both lines and opens the self-grading window.
- **Self-grading replaces the old star**: `Chưa ổn` marks the Câu difficult and clears its review schedule (`withDifficult`, `src/lib/review.ts`); `Ổn` clears the difficult mark. Skipped (no tap within the window) changes nothing. See `gradeCurrent` handling in `src/app/providers.tsx`.
- **Leitner review** (ADR 0011): intervals are 1, 3, 7, 14 days (`INTERVAL_DAYS`, `src/lib/review.ts`). A correct speaking-check answer advances the step (capped at 14 days); a wrong one resets to 1 day. Sessions draw up to 10 due sentences (`SESSION_SIZE`).
- **Speaking check** (optional, advanced): during the pause the browser hears the learner, scores word match, and appends an attempt event via `withAttempt` in `src/lib/lessons.ts`.

## 3. Timeline-ready data inventory

| Event | Timestamp today | Precision and loss |
|---|---|---|
| Speaking-check attempt | `attempts[].at` ISO string (`src/lib/lessons.ts`, `SentencePair.attempts`) | To the second; append-only events, synced as immutable progress fields. Best timeline source. |
| Lesson created | `Lesson.createdAt` (`src/lib/lessons.ts`) | To the second; one value per Bài. |
| Review due (future) | `Review.due` ms epoch + `step` (`src/lib/review.ts`) | Exact planned date; only the next due is stored, past dues are overwritten by the next result. |
| Next review result | `nextReview` recomputes `due` from now | The schedule itself is the projection source. |
| Self-grade Ổn/Chưa ổn | None: only `difficult: boolean` flips (`src/app/providers.tsx`) | No event, no time. If sync was on, the progress field's `changedAt` in `src/lib/sync.ts` approximates grade time (set at sync time, after the 20s quiet delay). If sync was off, the moment is unknowable. |
| Lesson completed | None: `completed: boolean` flips (`src/app/providers.tsx`) | No `completedAt`. Same sync-field approximation as self-grade. |
| Current position | `currentIndex` advances during playback | No per-Câu listen timestamps; only final index and completion state survive. |
| Recording captured | `StoredAudio.createdAt` (`src/lib/audio-store.ts`) | One recording per lesson (keyed by `lessonId`); a new recording overwrites the old time. |
| Published lesson | `Lesson.published.at` optional (`src/lib/lessons.ts`) | Only for public lessons. |
| Sync revision changes | Per-field `changedAt` in progress revisions (`src/lib/sync.ts`, `src/lib/sync-core.ts`) | Latest revision per device+kind+lesson only; history collapses on overwrite. Attempts survive as events inside progress fields. |

## 4. Gaps a timeline must decide

- Past self-grades and completions before any new logging have no true timestamp (except the sync approximation). A timeline drawn only from existing data would show attempts, creations, recordings, and due dates well, but grades and completions only where sync happened to stamp them.
- Listening without speaking check (the default mode) leaves no per-Câu event at all today: no record that a Câu was heard at a given time.
- Only the next `due` is stored, so a 10-year future view must be projected by simulating the capped 14-day step forward, not read from stored dates.

## 5. Implications for a 10-year schedule

- Projecting the current Leitner rule forward: a Câu answered correctly at every due date repeats every 14 days after reaching the cap, indefinitely. A 10-year axis is mostly that 14-day rhythm per Câu, denser for difficult or failed items.
- Any timeline that wants honest past grades/completions/listens needs a small append-only event log written at the moment of the act (grade tap, lesson completion, each practice pass), synced like attempts. Without it, the past half of the timeline is partly reconstructed and should be labelled as such.

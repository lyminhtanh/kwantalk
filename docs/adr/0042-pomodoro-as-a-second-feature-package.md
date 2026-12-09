# Pomodoro as the second feature package

Pomodoro is the second opt-in package behind `src/lib/features/registry.ts`, after cloud voice (ADR 0040). It is a study timer bound to one lesson at a time: a 25-minute work phase and a 5-minute break by default, advanced by wall clock rather than tick counting so a sleeping or throttled tab cannot drift it. This ADR records the PO decisions (PO-O1..PO-O7) that shaped the package before its code landed.

## Portable core

- **PO-O1 — Existence.** Pomodoro exists as package two, opt-in and off by default. Loading is lazy through the registry manifest; removal means deleting `src/features/pomodoro/` plus its one registry line. Cloud voice (ADR 0040) stays package one and is untouched.
- **PO-O2 — Lesson binding.** A session binds one specific lesson (`lessonId` plus a text snapshot taken at start). Starting with no lesson open is a no-op that notifies; the package never live-tracks a lesson change mid-session.
- **PO-O3 — Ports.** The package talks to the host only through narrow ports (`src/lib/features/ports.ts`): `lesson.selection/writeDone`, `clock.now/every`, `storage.get/set`, and `notify`. The pure engine (`src/features/pomodoro/engine.ts`) imports no DOM, store, or network; the host implements the ports. Unlike the Kwanmind sample there is no palette/chip/openPanel port — KwanTalk has no such host slot.
- **PO-O4 — Cycle.** Default work 25′ / break 5′. Steppers edit ±5′ only while idle, clamped to work 10–50 and break 1–15. Phases advance by comparing `now` with a stored `endsAt`, so a long sleep records the finished work session exactly once and lands in the right phase.
- **PO-O5 — Settings entry (deliberate ADR 0037 exception).** ADR 0037 hides Settings blocks until their feature is enabled — but a feature nobody can discover can never be enabled. Pomodoro therefore gets one always-visible toggle in the core Settings Learning card, the single documented exception. Off: no chunk, no panel, no chip. On: the registry loader fetches the chunk and the configuration block (sound, vibrate, work/break minutes) renders. Turning the package off deletes nothing.
- **PO-O6 — Explicit completion.** Expiry of a work phase creates only `pendingDoneLessonId`, a session-log entry, and a notification. It never marks the lesson done. Only the learner pressing "mark done" calls `lesson.writeDone` through the host commit path (`patchLesson` in the provider), and a missing lesson is refused with a notice. Lesson completion semantics elsewhere (ADR 0003) are unchanged.
- **PO-O7 — One storage key.** All package state lives under the single versioned key `kwantalk.pomodoro.v1` (`{v, enabled, settings, sessions[]}`, sessions capped at 500). Corrupt or wrong-version data resets to defaults silently. A running session is never persisted. The key never shares space with `kwankii.settings.v1` or `pimsleur.custom-lessons.v1`; the core owns the key shape so the toggle can read `enabled` without loading the chunk.

## Platform adapters

- In this stack, Next.js dynamic `import()` with the chunk named `feature-pomodoro`; the loader runs only when `readPomodoroEnabled()` is true. UI uses the shared design tokens (`var(--chip)`, `var(--green)`, existing Settings row classes) — no hardcoded hex values in the package.
- Rollback is one wiring step (pin `enabledWhen` to false or delete the manifest line). No data migration exists to undo: lessons and settings keys are untouched by the package.

## Supersession

- ADR 0037: superseded only for the Pomodoro toggle row in Settings (PO-O5). Every other block keeps its enabled-following visibility rule.
- ADR 0040: not superseded. The registry/ports shape is reused as-is; the pomodoro manifest is a second consumer proving the pilot generalizes. Cloud voice behaviour, keys, and events are untouched.

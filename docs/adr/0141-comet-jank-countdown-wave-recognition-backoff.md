# 0141 — Comet/Chromium jank: countdown and waveform off the render loop, recognition restart backoff

Status: accepted

## Context

The app felt stuttery in Perplexity Comet, a Chromium fork heavier than stock
Chrome. Measured with Playwright Chromium at 4× CPU throttling (390×844 and
1440×900, dev server) before the fix: home load had a 452–473ms longtask;
during the listen phase the stage recorded 27 DOM mutations in 2.5s; during
the speak phase 18 mutations in 3s with the countdown re-rendering every
200ms tick.

Suspects checked against the numbers:

- `SpeakCountdown` (`src/app/app-chrome.tsx`) held `now` in React state on a
  200ms interval, so it re-rendered 5×/second while speaking. It also called
  `useLessons()`, subscribing to the single giant provider value, so every
  provider state change (deadline extensions, `attempt`, voices…) re-rendered
  it again.
- `.wave` bars animated `height` — a layout property — every frame.
- `PracticeSession`'s seconds-left tick (ADR 0057) called `setSecondsLeft`
  with a fresh number five times a second; React re-rendered the whole
  practice subtree on each tick even when the displayed second was unchanged.
- `browserTranscriber` (`src/lib/transcribe/browser.ts`) restarted speech
  recognition synchronously in `onend`. On Chromium forks where `start()`
  fails fast (no on-device model, denied service), that is a tight
  main-thread loop — experienced as jank with no useful error surfaced.
- Searched and cleared: no `backdrop-filter`/`filter: blur` anywhere in
  `globals.css`; wake lock, Translator, `getDisplayMedia`, and
  `showDirectoryPicker` are already feature-detected with quiet fallbacks.

## Decision

- `SpeakCountdown` no longer subscribes to the lessons context (it receives
  `uiLang` as a prop) and is `memo`ized. The ring offset and seconds text are
  written through refs from the same 200ms tick; the text node only changes
  when the whole second changes. Deadline extensions still re-render it via
  props (ADR 0131 semantics unchanged: one shared deadline).
- `.wave` bars are fixed-height and animate `transform: scaleY` only
  (compositor). The reduced-motion fallback keeps the same 34px-equivalent
  bar height via `scaleY(0.53)`.
- The practice countdown tick bails out (`prev === next`) so unchanged
  seconds do not re-render.
- Recognition restarts back off exponentially (300ms doubling to a 3s cap),
  reset on the first result, and give up with `restart-failed` after 10
  consecutive empty restarts instead of looping forever. `stop()` clears a
  pending restart.

## Consequences

After the fix, same probe (dev build, 4× throttle): DOM mutation counts are
unchanged (27 listen / 18 speak) because the ring still has to move and the
seconds text still changes once a second — those are now direct DOM writes
on two nodes, with zero React renders on the 200ms tick (the tick contains
no `setState` and the component no longer subscribes to the lessons
context). Frame-gap and longtask counts on the dev build are dominated by
the ~450ms hydration longtask and do not separate the two versions; the
listen-phase wave no longer triggers layout (height → transform/scaleY).
Visual behaviour of the ring, wave, and countdown text is unchanged;
`prefers-reduced-motion` still disables both animations. ADR numbering may
shift on merge if a parallel branch takes 0141 first.

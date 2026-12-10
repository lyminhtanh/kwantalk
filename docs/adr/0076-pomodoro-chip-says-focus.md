# Pomodoro chip says "focus", not bare "timer"

The floating Pomodoro chip (ADR 0042 amended, `src/app/pomodoro-host.tsx`) showed a bare "Hẹn giờ"/"Timer" while idle and a bare clock while running — visually the same word as the sleep-timer chip (🌙 "Hẹn giờ: …", `player.sleepChip` in `src/app/app-chrome.tsx`), so a non-tech user easily confused the focus timer with sleep timer and could tap/cancel the wrong one. PO point 1 (elderly low-vision phone user).

Decision:

1. Visible chip label: idle → "Hẹn giờ tập trung" / "Focus timer"; running → "Tập trung: {time}" / "Focus: {time}" (keys `player.pomodoroChipIdle`, `player.pomodoroChipRunning` in `src/lib/i18n.ts`, vi+en).
2. `aria-label` matches the meaning in full: idle = the idle label; running = "Hẹn giờ tập trung: còn {time}" / "Focus timer: {time} left" (`player.pomodoroAriaRunning`).
3. Unchanged: the 🌙 sleep-timer chip and its wording; chip tap still opens the same Pomodoro panel/sheet; running/idle visibility rules unchanged.

Consequences: the two chips are distinguishable by word alone at a glance and by screen reader; no state, storage, or behaviour change.

# 0053 — Danger group set far apart; large in-app delete confirmation

Older learners feared slipping onto "Xoá bài" next to everyday menu items, and the browser confirm was small and hard to read.

## Decision

- In the lesson-card ⋯ menu the Nguy hiểm group stays last (PR33 grouping unchanged) but is separated from the group above by a clear gap (half the `--kt-touch-min` token, plus the divider), not the divider alone. "Xoá bài" / "Xoá âm thanh" always render in the `--danger` token (previously danger only on hover).
- Tapping either danger item opens a large in-card confirmation (`role="alertdialog"`, `data-testid="delete-confirm"`) instead of `window.confirm`: heading is the action name, body text at the `--kt-font-body` token names the lesson and the consequence — for a lesson: "Bài và tiến độ của bài này sẽ bị xoá. Hành động này không hoàn tác được." (no undo exists for lesson deletion, verified in `providers.tsx` `deleteLesson`, so none is promised); for audio: the recording is deleted, text/translations stay, not undoable. Buttons are at least `--kt-touch-primary` tall; the confirm button is filled `--danger`.
- `deleteLesson` in `src/app/providers.tsx` no longer confirms itself (its only caller is the Library card, which now confirms before calling it) — matching the earlier ADR 0029 split, re-applied after the ADR 0035 revert restored the browser confirm.
- All other menu groups and other screens' confirmations are unchanged. Styling uses existing design tokens only (`--danger`, `--kt-touch-min`, `--kt-touch-primary`, `--kt-font-body`, `--kt-radius-card`, `--surface`, `--ink`, `--line`); no new token, no hex.

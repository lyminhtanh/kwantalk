# ADR 0100: Home Continue button for a completed lesson says "listen again from the start"

PO S01 point 3: when the Home resume card shows a completed Bài (the ADR 0080 fallback — most recently listened completed Bài), the primary button read "Tiếp tục học" / "Continue learning" even though tapping it restarts the lesson from Câu 1 (`startRecent` → `playLesson`). A first-time user reads "Tiếp tục học" as resuming where they left off; the small `home.continueDoneNote` line said otherwise, but the button itself named the wrong action.

Decision (minimal, wording only; click behaviour, progress bar, and the done note are unchanged):
1. When `resumeLesson.completed`, the primary button label is `player.listenAgainFromStart` (vi "Nghe lại từ đầu", en "Listen again from the start") — an existing i18n key reused verbatim, so no new key is added. A mid-lesson Bài keeps `home.continueLearning` ("Tiếp tục học" / "Continue learning").
2. The full progress bar and `home.continueDoneNote` ("Bài đã học xong · bấm để nghe lại từ đầu") stay as-is; the button now agrees with them instead of contradicting them.
3. Playwright (`e2e/home-onboarding.spec.ts`) asserts the completed-only case has the "Nghe lại từ đầu" button label and the in-progress case still reads "Tiếp tục học", with the ADR reason inline.

Verified with lint, typecheck, unit, worker, perf budget, and the home-onboarding Playwright spec.

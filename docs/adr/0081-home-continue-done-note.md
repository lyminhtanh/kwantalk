# 0081 — Home Continue card says a finished Bài replays from the start

Status: accepted (2026-12-10)

Amends: ADR 0080 (Home Continue reopens the most recently listened completed Bài)

Context: An elderly phone-user PO walk (2026-12-10, point 5) found the Home
"Tiếp tục học" card for a completed Bài (ADR 0080) shows a full progress bar
and the maximum sentence count ("Câu 12/12"). That reads as "not finished
yet", so the user hesitated to tap, fearing a restart from the beginning
would waste effort — even though replaying from Câu 1 is exactly what the
button does.

Decision:

- When the Continue card's Bài is completed, it shows one small note line
  (`home.continueDoneNote`, i18n vi+en): vi "Bài đã học xong · bấm để nghe lại
  từ đầu", en "Lesson finished · tap to listen again from the start".
- A Bài in progress is unchanged: no note, same progress line and bar.
- Selection, progress bar, and the tap behaviour (ADR 0080: `playLesson`
  restarts a completed Bài from Câu 1) are unchanged — this is wording only.

Consequences: a finished Bài in the Continue card no longer looks unfinished;
the note spells out that tapping replays from the start, which is the
behaviour the user was unsure about. Playwright `home-onboarding.spec.ts`
covers: completed-Bài Continue shows the note, in-progress Continue does not.

# 0058 — Practice done: secondary button names its destination; summary uses Ổn

Status: accepted (2026-12-09)

Context: a non-tech end-user session (point 1 of the 2026-12-09 review)
found two wording problems on the practice (`practice-done`) screen.
First, the secondary button kept the bare label "Xong" (ADR 0056
demoted it but did not rename it), so a nervous learner could not tell
whether tapping it returned to the Học home screen or just closed the
session back to Settings, where the session is opened from. Second,
the done summary reported "Đã ôn N câu · đúng M", using đúng/sai
vocabulary, while the listening player and the practice self-grade
buttons already say Ổn/Chưa ổn for the same judgement — the learner
had to stop and translate between two wordings for one act.

Decision:

- The secondary button in `practice-done` now names its real
  destination and differs from the primary CTA, mirroring ADR 0056's
  one-primary-CTA rule:
  - while sentences are still due the primary CTA is "Ôn tiếp câu khó"
    (`practice.moreDue`, starts a fresh session) and the secondary is
    "Về trang Học" (`player.backHome`, navigates to `/`);
  - when nothing is due the primary CTA is "Về trang Học" and the
    secondary is "Về Cài đặt" (`practice.backToSettings`, closes the
    session back to the Settings page it was opened from).
  The secondary never shares the primary's label in either state, and
  the primary keeps the `--kt-touch-primary` (≥52px) size via
  `.btn.primary`; no mechanism changes (close/goHome/restart are the
  existing handlers).
- Wording audit of `practice.*` strings: the self-grade buttons in
  practice already used `player.ok`/`player.notOk` (Ổn/Chưa ổn), so no
  button relabelling was needed there. The remaining đúng/sai wording
  was the summary (`practice.summary`) and the schedule hint
  (`practice.scheduleHint`). The summary now reads "Đã ôn {total} câu ·
  Ổn {correct}" (EN: "Reviewed {total} sentences · Got it {correct}"),
  and the schedule hint keeps its longer explanatory sentence with the
  same intervals, reworded to "Câu Ổn sẽ quay lại sau … Câu Chưa ổn
  quay lại sau …" so one judgement word is used everywhere. The stored
  tally field and grading mechanism (`withGrade`) are unchanged; only
  displayed words changed.
- Playwright locators that matched the old words were updated to the
  new labels ("đúng 1" → "Ổn 1" in `practice-summary` expectations;
  the done-screen "Xong" clicks → "Về Cài đặt" where nothing was due),
  and the skip test now also asserts the secondary reads "Về trang
  Học" while "Ôn tiếp câu khó" is primary. Other "Xong" buttons
  elsewhere (vault/schedule cards, lesson end) are untouched.

Consequences: the done screen always shows two buttons whose labels
state where each leads, with no label shared between them, and the
practice screen speaks the same Ổn/Chưa ổn language as the listening
player. English follows the existing player EN words (Got it / Not
yet).

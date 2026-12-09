# Player words name the real hold gesture and the mic-failure self-grade

PO end-user walkthrough (2026-12-09, points 3-4): two player strings confused a first-time learner.

Decision: wording only in `src/lib/i18n.ts` (`player.holdHint`, `player.micErrorHint`, vi+en); no mechanism change.

Real mechanism checked in code before writing: in the reveal phase, `app-chrome.tsx` `beginHold` fires `holdGrade()` after a 500ms press on the sentence area (`.holdable` / `hold-to-read`), and `providers.tsx` resolves the hold race to stop the 4s grade countdown indefinitely until the learner taps Ổn/Chưa ổn. So the hint now says exactly that — "Muốn dừng đếm để tự chấm: giữ tay lên câu khoảng nửa giây, rồi bấm Ổn hoặc Chưa ổn" — instead of the vague "Giữ tay ở đây một lúc để xem điểm". It stays under the sentence area at the body token (ADR 0048).

When the machine could not hear (mic failure), the hint at the self-grade block (`SpeakingFeedback` in `app-chrome.tsx`, rendered above Ổn/Chưa ổn) now reads "Máy không nghe được. Bạn tự bấm Ổn nếu thấy mình nói đúng, bấm Chưa ổn nếu chưa đúng." — merging the old "chuyển sang tự chấm" phrasing into that one sentence, not showing two overlapping lines. The practice-screen toast (`practice.micFailSwitch`) is untouched.

Verified with lint, typecheck, unit, worker, and Playwright (`e2e/player-mini.spec.ts` asserts the new hold-hint text in reveal; `e2e/my-lessons.spec.ts` asserts the new mic-failure sentence).

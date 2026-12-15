# Assistant graduation, plain send/mic labels, settings scroll restore

Audit 2026-12-15 (long-term PO #1, novice PO #5): the assistant shows the same onboarding greeting, sample questions and "Làm ngay" block to years-long users every time; the novice was unsure whether ↑/"Gửi" sends vs the mic records, and feared the cloud-voice button costs money; Settings forgets where the learner was.

Decisions:

1. After 2 of the learner's own typed questions (form submit / Enter — sample-chip and topic taps do not count), the assistant is "graduated": greeting, sample questions, "Làm ngay" block and the fallback sample bar stop by default. A quiet "Mở hướng dẫn cho người mới" link restores them for that session. First run is unchanged. The count persists in `kwankii.guide-own-questions.v1`.
2. Cloud voice runs in the learner's own Cloudflare account; the in-app note already said free-tier (~7,000 chars/day, no KwanTalk fee) but only inside the onboarding block. The note now also shows whenever the "Cài giọng đám mây" chip shows, graduated or not. Send keeps its visible "Gửi" label; its aria-label becomes "Gửi câu hỏi" and the mic's becomes "Nhập câu hỏi bằng giọng nói (chưa gửi)" so the two are unmistakable (i18n both languages).
3. Settings remembers its scroll offset in `kwankii.settings-scroll.v1` (passive scroll listener) and restores it on return, unless the URL has a `#settings-…` anchor. A frequent-settings shortcut row was skipped: the existing TOC chips from #275 already jump to the four groups; another row adds bundle and clutter for the same job.

Verified already-done, not redone: suggestion chips wrap (`flex-wrap` on `.guide-chips`, ADR 0172) and the list fade cue exists — cross-platform #5 needs no change.

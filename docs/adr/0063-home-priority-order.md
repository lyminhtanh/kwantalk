# 0063 — Home single priority order: continue, today, difficult, sample/recent

Status: accepted (2026-12-09)

Amends: ADR 0061 (Home today CTA), ADR 0052 (continue CTA)

Context: A ~65yo end-user walk (2026-12-09, point 5) found Home stacking up to
four simultaneous calls to action — "Tiếp tục học" (lesson in progress),
"Hôm nay còn … câu cần ôn" today line, "Câu khó" card, and sample/recent —
with two of them styled as primary. Slow, careful hands did not know which to
tap first and feared tapping the wrong card.

Decision (top→bottom, unchanged destinations/functions for every block):

1. **Tiếp tục học** (resumeLesson, ADR 0052) — a lesson already started is the
   strongest commitment; finishing it first clears the open loop.
2. **Hôm nay còn … câu cần ôn** (ADR 0061) — due sentences are time-sensitive
   (spaced repetition), so next.
3. **Câu khó** — self-graded weak sentences; valuable but learned, not due.
4. **Bài mẫu / recent lessons** — exploration/entry points, last.

- Only the topmost present task keeps the prominent `.btn.primary` style:
  continue when present; otherwise today keeps `.primary`; difficult/sample/
  recent never do. Secondary buttons reuse the existing `.btn` token styling
  (`brand.ts` tokens), no new tokens.
- With no lesson in progress, today moves to the top automatically (it is
  simply the first rendered block).

Consequences: exactly one primary CTA on Home at any time; order is stable in
DOM (screen readers follow the same priority). Playwright
`home-onboarding.spec.ts` asserts continue < today < difficult bounding-box
order and that only continue's button is `.primary` when all three exist,
plus today is primary when no lesson is in progress.

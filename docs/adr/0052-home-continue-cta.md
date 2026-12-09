# 0052 — Home: one prominent "Continue learning" CTA for the most recent unfinished Bài

Status: accepted (2026-12-09)

Context: a cross-platform familiarity review (Duolingo habits) found Home had
three equal recent cards and no single "continue where I left off" entry, and
each recent card's link read "Xem chi tiết ›" (Details) while actually jumping
to the Library, suggesting it opened that Bài's detail.

Decision:

- Home shows exactly one prominent CTA, "Tiếp tục học" / "Continue learning",
  only when an own (non-sample) Bài is unfinished with `currentIndex > 0` and
  `completed: false`. The Bài chosen is the most recently added such Bài in
  store order (the same newest-first order the recent cards use; Bài carry no
  `updatedAt`, so none is invented). The sample Bài is excluded — its own card
  is already the entry when no own Bài exists.
- The CTA sits above the recent cards, names the Bài, and shows only real
  progress from stored data: "Câu {currentIndex+1}/{pairs.length}". No streak,
  minutes-today or invented counters. Tapping it opens and plays that Bài at
  its stored position, like the recent card's play button.
- The misleading recent-card link "Xem chi tiết ›" is renamed to state its
  destination: "Xem bài trong Thư viện" / "View lesson in Library".
- The CTA is a `btn primary` (≥52px via the `--kt-touch-primary` token, no
  hard-coded sizes or colours). When no Bài qualifies, nothing renders.

# ADR 0104 — Difficult-session badge in the shared player head

Context (PO review-A, item 4): "Nghe thường" and "Luyện câu khó" share one
player sheet; the only distinction was the `player.difficultPrefix` title
prefix, and seek/progress still follow the original lesson index.

Decision:

1. When `playing.kind === "difficult"` (and not ended), the player head shows
   a fixed badge `Câu khó · {n} câu` / `Difficult · {n}`
   (`player.difficultBadge`, `data-testid="difficult-session-badge"`, existing
   `.source-badge` token class — no new CSS, no hardcoded colours), where
   `{n}` counts every difficult pair in the store (the size of the queue
   `playDifficult` builds). The old `player.difficultPrefix` keys are removed
   and the EN badge shortened, keeping the ADR 0046 perf budget in check.
2. `SentenceSeek` deliberately NOT switched to queue-position in this PR:
   the seek/progress contract (`goTo` by original lesson index, ADR 0049) is
   shared with the mini player and normal lessons, so remapping it only for
   difficult sessions risks breaking prev/next/seek parity. Badge + testid
   first; queue-position seek is a follow-up needing its own queue-state
   plumbing in `providers.tsx`.
3. Perf: no new CSS class and the removed prefix strings offset the badge
   strings; verified with the perf gate (see PR).

Verification: lint, typecheck, and the new Playwright test in
`e2e/my-lessons.spec.ts` ("difficult session badge shows in player head,
normal play has none", held speech) plus the perf gate.

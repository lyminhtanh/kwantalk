# 0053 — Slim the guide opening: 4 primary chips, Việc khác, first 6 topics

## Context

PO audit §2.4 / conclusion 3: a freshly opened assistant showed 23 competing
tap points — 3 sample questions, 7 action chips, and 13 topic chips inside
the details.

## Decision

1. Keep the 3 sample questions unchanged.
2. At most 4 primary action chips show at opening, each under its existing
   visibility condition: Cài giọng đám mây (`needsSetup`), Tìm bài cộng
   đồng (always), Đăng bài (`canPublish`), Đồng bộ Drive (always).
3. The remaining chips (Gỡ bài đã đăng — only when a lesson is published,
   Ngăn bài theo ngôn ngữ, Lịch ôn) move behind one "Việc khác" toggle
   chip. No feature is removed; each keeps its existing condition.
4. Topics: the details summary is relabelled "Xem tất cả chủ đề", shows
   only the first 6 topics, and a "Xem thêm" chip reveals the rest.
5. Both expansions reset whenever the panel is opened. Styling reuses the
   existing token-driven `.chip` classes; no new hardcoded values.

## Consequences

Visible tap points at opening drop from 23 to 8 (3 sample + up to 4 primary
+ Việc khác), with topics hidden behind the details as before. Secondary
actions and topics 7–13 are one tap deeper.

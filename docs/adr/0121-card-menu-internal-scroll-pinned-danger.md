# ADR 0121 — Menu thẻ bài cuộn nội bộ trong viewport, nhóm Nguy hiểm ghim cuối menu

Status: Accepted

## Context

Audit final2 mục 6.1 + C1 (mức Cao): menu thẻ bài một cột (ADR 0116) cao hơn
màn hình điện thoại — mục "Xóa bài" của nhóm NGUY HIỂM nằm dưới fold, người
dùng phải cuộn cả trang mới thấy hành động nguy hiểm, đúng lúc cần thấy rõ
để tránh bấm nhầm và xác nhận có chủ ý.

## Decision

- `.lib-menu` bị giới hạn chiều cao trong viewport bằng token:
  `max-height: calc(100dvh - var(--kt-touch-min) * 4)` — không hardcode px
  màn hình.
- Thân menu (ba nhóm Học & Nghe / Sửa & Tổ chức / Chia sẻ) nằm trong vùng
  `.lib-menu-scroll` cuộn nội bộ (`overflow-y: auto`, `overscroll-behavior:
  contain`, cuộn mượt iOS) — cuộn trang không còn là cách duy nhất để thấy
  hết menu.
- Nhóm NGUY HIỂM tách khỏi vùng cuộn, thành footer ghim cuối menu
  (`flex: 0 0 auto`, nền `--surface`, giữ đường kẻ ngăn cách và khoảng cách
  theo `--kt-touch-min`) nên "Xóa bài" luôn nhìn thấy ngay khi mở menu.
- Khi mở menu, trang cuộn đúng phần tràn (`overflow = rect.bottom - innerHeight`,
  cuộn tức thì) để mép dưới footer nguy hiểm nằm trong viewport. Đo thực tế:
  `scrollIntoView(nearest)` để bottom ở 924–952px trong viewport 844px, còn
  cách cuộn theo overflow đo được đưa bottom về 835.8px @844.
- Mọi mục giữ `min-height: var(--kt-touch-min)` (≥48px) — không mục nào bị
  bóp chiều cao để vừa màn hình.

## Consequences

- Menu không bao giờ tràn quá viewport; hành động nguy hiểm luôn hiển thị
  nhưng vẫn tách riêng bằng kẻ ngăn và màu `--danger`, và vẫn qua dialog
  xác nhận (ADR 0115) trước khi xoá thật.
- Các nhóm phía trên có thể phải cuộn trong menu ở màn hình thấp; nhóm
  nguy hiểm không bao giờ bị chôn dưới fold.
- E2E khẳng định chiều cao menu ≤ viewport, nút "Xóa bài" nằm trong
  viewport, vùng thân menu cuộn nội bộ (`overflow-y: auto`), và mọi mục
  vẫn ≥48px.

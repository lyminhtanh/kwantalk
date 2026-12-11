# 0126 — Nét tiêu đề thư viện đủ vùng chạm, hàng lọc gói một hàng cuộn ngang

- Trạng thái: Chấp nhận
- Ngày: 2026-12-11

## Bối cảnh

Audit mobile B (2026-12-11): nút mở/phát bài ở thẻ thư viện (`.lib-title-btn`)
chỉ cao ~21.6px ở 390/360px — dưới 44pt (project token `--kt-touch-min` = 48px).
Hàng lọc ở thư viện (3 chip nguồn + select sắp xếp) xuống 3 hàng dọc, chip thứ
ba chiếm riêng nửa hàng, tốn chiều cao trên màn ngắn.

## Quyết định

- `.lib-title-btn`: `min-height: var(--kt-touch-min)` với padding dọc suy từ
  token (`(touch-min/2) - 0.675em` mỗi phía, khớp `line-height:1.35`) để dòng
  chữ nằm giữa vùng chạm mà vẫn là block nên ellipsis một dòng hoạt động —
  trong khi `.lib-title` giữ nguyên
  ellipsis một dòng (`white-space:nowrap; overflow:hidden; text-overflow:
  ellipsis; min-width:0`) nên tên dài vẫn cắt ở cuối, không phá bố cục thẻ
  (ADR 0125).
- `.lib-filter-row` / `.lib-pills`: một hàng duy nhất, `flex-wrap:nowrap`,
  hàng cuộn ngang trong (`overflow-x:auto`, ẩn scrollbar, `overscroll-behavior-x:
  contain`); `.lib-pill` và `.lib-sort` `flex:none; white-space:nowrap` giữ
  target theo token. Cuộn ngang chỉ xảy ra trong hàng lọc, không làm tràn trang.

## Hệ quả

- Hàng lọc cao một target (48px) thay vì ~3 hàng; chip/select ngoài tầm nhìn
  cuộn ngang tới được bằng vuốt.
- Card cao hơn ~26px ở hàng tiêu đề (vùng chạm thật), tên dài vẫn ellipsis.
- Test hồi quy ở `e2e/mobile-tap-targets.spec.ts` (360/390px): đo chiều cao
  `.lib-title-btn` ≥44, ellipsis không tràn, hàng lọc một hàng, `scrollWidth`
  trang ≤ `clientWidth`.

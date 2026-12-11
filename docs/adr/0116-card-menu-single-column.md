# ADR 0115 — Menu thẻ bài một cột trong thẻ, ẩn nút Trợ lý khi menu mở

Status: Accepted

## Context

Audit C-detail (mục 1, mức Cao): context menu trên thẻ bài ở Thư viện vỡ bố cục —
các nhóm "Học & Nghe" / "Sửa & Tổ chức" / "Chia sẻ" xếp hai cột nên mục bên phải
lệch hàng, tràn cảm giác khỏi thẻ; nhóm "NGUY HIỂM" nằm dưới đáy màn hình và bị
nút nổi "Trợ lý" che đúng vùng menu; người dùng phải tự cuộn trang để thấy hết.

Nguyên nhân: `.lib-menu` dùng `display:flex; flex-wrap:wrap`, các `.lib-menu-group`
chỉ rộng theo nội dung, nên chiều cao khác nhau giữa các nhóm làm các mục cùng
"hàng" lệch trục dọc.

## Decision

- Menu thẻ chuyển thành **một cột toàn chiều rộng trong thẻ**: `.lib-menu` là cột
  dọc (`flex-direction:column`), mỗi nhóm và mỗi mục chiếm 100% chiều rộng thẻ,
  chữ căn trái. Nhóm nguy hiểm giữ nguyên đường kẻ ngăn cách và khoảng cách tách
  riêng (margin/padding theo `--kt-touch-min`) ở cuối.
- Khi menu mở, nút nổi "Trợ lý" (`.guide-fab`) bị ẩn qua `body:has(.lib-menu)`
  để không che vùng menu; đóng menu nút hiện lại.
- Khi mở menu, trang tự cuộn tối thiểu (`scrollIntoView block:"nearest"`, tôn
  trọng `prefers-reduced-motion`) để phần đầu menu vào tầm nhìn, cùng mẫu với
  dialog xoá (ADR 0101).
- Màu/kích thước chỉ dùng design token sẵn có (`--line`, `--muted`, `--ink`,
  `--chip`, `--danger`, `--kt-touch-min`, `--kt-font-meta/caption`,
  `--kt-radius-card`) — không hardcode giá trị mới. Vùng chạm mỗi mục giữ
  tối thiểu `--kt-touch-min`.

## Consequences

- Menu cao hơn bản hai cột; trang cuộn theo thay vì menu bị cắt/che. Nhóm nguy
  hiểm luôn ở cuối, tách rõ.
- E2E `my-lessons.spec` khẳng định các nhóm cùng cột trái, mọi mục cùng chiều
  rộng, FAB Trợ lý ẩn khi menu mở, và menu nằm trong luồng của thẻ thay cho
  khẳng định cũ "menu phải nằm hẳn trên tabbar".

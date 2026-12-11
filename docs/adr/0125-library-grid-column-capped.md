# 0125 — Thư viện không được giãn cột lưới theo bài dài nhất

- Trạng thái: Chấp nhận
- Ngày: 2026-12-11

## Bối cảnh

Người dùng báo trên Android: màn Thư viện tràn màn hình, thẻ bài và nút
Trợ lý bị cắt ở mép phải, thanh điều hướng dưới không dính đáy. Tái hiện
local (390px, bài mẫu tên rất dài): bề rộng layout bị ép thành 554px,
mọi thẻ bài đều giãn theo thẻ có tên dài nhất.

Nguyên nhân: `.lib-list` là grid một cột mặc định (track `auto`), cột tự
giãn theo nội dung lớn nhất của các thẻ thay vì bị giới hạn bởi bề rộng
vùng chứa. Layout viewport phình theo khiến thanh dưới dạng `fixed` nằm
ngoài vùng nhìn thấy.

## Quyết định

- `.lib-list`: `grid-template-columns: minmax(0, 1fr)` để cột không bao
  giờ vượt vùng chứa.
- `.lib-card`: `min-width: 0` để thẻ co lại trong cột.

## Hệ quả

- Tên bài dài vẫn bị cắt bằng dấu ba chấm như trước (`.lib-title` đã có
  ellipsis), chỉ là thẻ không còn làm phình cả trang.
- Test hồi quy `e2e/viewport-geometry.spec.ts` (ADR 0125) seed bài tên
  dài và đo bề rộng layout, mép phải thẻ/FAB, vị trí thanh dưới.

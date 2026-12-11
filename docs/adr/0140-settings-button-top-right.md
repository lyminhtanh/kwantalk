# 0140 — Nút Cài đặt phát chuyển lên góc trên bên phải màn học

- Trạng thái: Chấp nhận
- Ngày: 2026-12-11

## Bối cảnh

Quan sát người dùng: nút "Cài đặt phát" và công tắc "Hiện chữ" nằm ở
cuối màn hình khi chưa phát, bị ẩn trong lúc đang học. Người học không
tìm thấy chỗ bật hiện câu tiếng Việt trong lúc đoán.

## Quyết định

- Nút mở Cài đặt phát chuyển lên góc trên bên phải của màn học (biểu
  tượng bánh răng, vùng chạm theo token), luôn thấy được kể cả đang
  phát.
- Công tắc "Hiện chữ" giữ nguyên trong tấm Cài đặt phát; từ nay mở
  được ngay giữa lúc học.
- Bỏ nút mở bản chữ dài ở cuối màn hình khi chưa phát để tránh trùng.

## Hệ quả

- Mở Cài đặt ngay lúc học vẫn giữ nguyên các lựa chọn đã áp dụng tại chỗ.
- ADR 0045 (ẩn chip cài đặt khi đang phát) bị thay thế ở điểm nút mở:
  chip trên thanh phát vẫn ẩn, riêng nút góc trên luôn hiện.

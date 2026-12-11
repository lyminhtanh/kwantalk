# 0132 — Mặc định nghe tiếng Việt, nói tiếng Anh; giá trị cũ chưa từng được chọn chủ động sẽ quay về mặc định

- Trạng thái: Chấp nhận
- Ngày: 2026-12-11

## Bối cảnh

Người dùng xác nhận thứ tự học mặc định phải là nghe tiếng Việt rồi nói
tiếng Anh (`vi-first`). Code khởi tạo đã đúng mặc định này, nhưng bản đã
lưu `en-first` từ các phiên bản cũ (chưa từng có cờ đánh dấu "đã chọn chủ
động") được khôi phục khi mở app, khiến máy cũ vẫn học Anh trước.

## Quyết định

- Mặc định khi chưa có lựa chọn chủ động: `vi-first`.
- Cài đặt chỉ giữ `en-first` khi có cờ `practiceOrderExplicit: true`, cờ
  này chỉ được đặt khi người dùng tự đổi thứ tự trong Cài đặt phát.
- Giá trị `en-first` đã lưu mà không có cờ được coi là mặc định cũ và
  quay về `vi-first` một lần khi mở app.

## Hệ quả

- Người dùng từng chủ động chọn Anh trước chỉ giữ lựa chọn đó từ nay,
  sau khi chọn lại một lần trong Cài đặt phát.
- Các cài đặt khác trong cùng bản lưu không bị ảnh hưởng.

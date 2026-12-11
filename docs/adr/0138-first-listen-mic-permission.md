# 0138 — Xin quyền micro ngay lần nghe đầu tiên khi chế độ nói đang bật

- Trạng thái: Chấp nhận
- Ngày: 2026-12-11

## Bối cảnh

Người dùng chưa cấp quyền micro: trước đây quyền chỉ được chạm tới ở pha
nói đầu tiên (qua nhận dạng giọng), lúc đó hộp xin quyền xuất hiện trễ
giữa bài học và dễ bị bỏ qua/trượt.

## Quyết định

- Khi bắt đầu phát một lượt nghe/học và chế độ nói đang bật, app kiểm
  trạng thái quyền micro trước mọi pha: nếu chưa cấp (`prompt`) thì xin
  quyền ngay trong lượt bấm phát đó, rồi dừng stream mẫu ngay.
- Quyền đã cấp thì không xin lại; mỗi phiên chỉ chủ động xin một lần khi
  trình duyệt không báo được trạng thái.
- Người dùng từ chối: giữ nguyên luồng lỗi micro hiện có ở pha nói
  (thông báo + nút thử lại), không chặn nghe các phần còn lại.

## Hệ quả

- Hộp xin quyền của trình duyệt xuất hiện ở lần nghe đầu tiên thay vì
  giữa chừng pha nói đầu tiên.
- Nhận dạng giọng ở màn Trợ lý không thay đổi hành vi.

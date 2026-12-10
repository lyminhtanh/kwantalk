# ADR 0092: gọi một lượt ôn là "lần ôn", không gọi là "phiên ôn"

Ngày: 2026-12-10. Nguồn: PO khách ảo mới (subagent 11cc9d1e59caa82e, điểm 1).

## Quyết định

Nhãn người dùng nhìn thấy quanh cỡ phiên luyện đổi sang lời thường, cả vi lẫn en:

- vi: `practice.sessionSizeLabel` "Số câu mỗi phiên ôn" → "Số câu mỗi lần ôn";
  `practice.sessionSizeHint` "Áp dụng từ phiên ôn tiếp theo, không đổi phiên đang chạy."
  → "Áp dụng từ lần ôn sau, lần đang ôn dở không đổi.";
  `practice.progressLabel` "Tiến độ phiên ôn" → "Tiến độ lần ôn";
  lỗi lưu cỡ trong `practice-prefs.ts` và mở đầu trang guide review cũng đổi cùng cách.
- en: "review session" → "review round" ở `sessionSizeLabel`/`sessionSizeHint`/
  `progressLabel`/`dialogLabel`, cho khớp vi.

## Cách chọn: chữ nào đổi, chữ nào giữ

Đổi mọi chỗ "phiên" mà nghĩa là một lượt ôn tập và người dùng đọc thấy.
Giữ nguyên các nghĩa khác, không liên quan lượt ôn:

- "Phiên bản" (version) trong About/Cài đặt — giữ.
- "phiên âm" (phonetics) và "lõi phiên luyện" trong `about.mascotBody` — thuật ngữ
  nghe/phiên âm, giữ.
- "Phiên tập trung" của Pomodoro — tính năng riêng, giữ.
- Tên biến/hàm/khoá lưu trữ (`sessionSize`, `kwankii.practice.v1`) — không hiển thị
  cho người dùng, giữ nguyên để không phá dữ liệu đã lưu.

## Lý do

Người mới chỉ hiểu "mỗi lần ôn"; chữ "phiên" làm khựng dù câu còn lại đã dễ hiểu
(PO điểm 1). Chữ mới ngắn hơn hoặc bằng chữ cũ nên không ảnh hưởng perf budget.

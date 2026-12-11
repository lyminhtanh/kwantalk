# 0139 — Việt trước: đang đoán chỉ hiện tiếng Việt, hết giờ mới hiện tiếng Anh

- Trạng thái: Chấp nhận
- Ngày: 2026-12-11

## Bối cảnh

Quan sát người dùng trên màn học: ở thứ tự Việt trước, câu tiếng Anh
được hiện to suốt pha nghe và pha nói, nên người học nhìn thấy đáp án
trước khi kịp đoán/nói. Cách học đơn giản và đúng mục đích hơn: chỉ hiện
câu tiếng Việt (câu gợi ý), người học tự nói tiếng Anh trong lúc đếm
ngược, hết giờ mới hiện câu tiếng Anh kèm giọng mẫu.

## Quyết định

- Thứ tự Việt trước (`vi-first`): trong pha phát câu gợi ý (prompt) và
  pha nói, màn hình chỉ hiện câu tiếng Việt (nếu bật hiện chữ) cùng vòng
  đếm; câu tiếng Anh không hiện.
- Câu tiếng Anh chỉ xuất hiện từ bước giọng mẫu (sau khi hết thời gian
  đoán) và ở màn hiện đáp án để tự chấm.
- Thứ tự Anh trước (`en-first`) giữ nguyên: câu tiếng Anh là câu gợi ý
  nên hiện như cũ.

## Hệ quả

- Cần biết bước hiện tại là câu gợi ý hay giọng mẫu: player phát thêm
  loại bước (`prompt`/`model`/`reveal`) xuống giao diện.
- ADR 0127 (câu đang học luôn hiện khi phát) bị thay thế cho trường hợp
  Việt trước; Anh trước không đổi.

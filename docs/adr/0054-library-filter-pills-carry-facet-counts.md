# 0054 — Thư viện: số đếm trên pill lọc (đếm facet loại trừ chính pill đó)

## Quyết định

Mọi pill lọc ở Thư viện hiện kèm số đếm thật ngay trên pill: hai pill bật/tắt
"Đã hoàn thành" và "Có câu khó" (PR43), và ba pill nguồn Tất cả / Ghi âm /
Đang học (dữ liệu rẻ tương đương, cùng một vòng lặp trên store đã có).

Số đếm là **facet count loại trừ chính pill đó**: mỗi pill đếm các bài thỏa
mọi điều kiện lọc *còn lại* đang áp (vault, tìm kiếm, và các pill khác) nhưng
chưa áp chính điều kiện của pill đó. Hệ quả:

- Pill đang bật không tự sập về 0 — người học vẫn thấy "bấm vào sẽ còn
  bao nhiêu bài" ngay cả khi đã bật.
- Bật một pill khác làm số của pill này đổi theo, đúng nghĩa "kết quả nếu
  thêm điều kiện này vào các điều kiện hiện tại".
- Nhóm nguồn là radio: mỗi lựa chọn đếm trước khi áp nhóm nguồn, tôn trọng
  vault/tìm kiếm/đã xong/có câu khó đang bật.

## Vì sao không đếm toàn bộ thư viện thuần

Đếm trên toàn bộ (bỏ qua mọi lọc khác) sẽ hứa một con số mà bấm vào không
đạt được khi đang có tìm kiếm/vault khác — tệ hơn là không hiện số. Cách
loại-trừ-chính-pill-là cách nhất quán duy nhất cho cả pill bật/tắt lẫn radio.

## Phạm vi

Chỉ hàng pill và hàm đếm trong `my-lessons/page.tsx` (+ một class token cho
số đếm). Hành vi lọc, render-limit 30 bài/đợt của PR43 giữ nguyên; card/menu
không chạm.

# 0109 — Ẩn pill lọc bật/tắt rỗng (ngoại lệ hiển thị của ADR 0054)

## Bối cảnh

Thư viện hiện đủ ba pill bật/tắt (Đã hoàn thành / Đã tải / Có câu khó) kể cả khi
facet count của pill đó bằng 0 — ví dụ thư viện 1 bài chưa hoàn thành, chưa có
câu khó, chưa tải offline vẫn chiếm một hàng pill với ba số "0 bài" vô dụng
(Review-A #2). Pill nguồn (radio) và pill vault không thuộc phạm vi này.

## Quyết định

Bổ sung một ngoại lệ hiển thị cho ADR 0054 (cách đếm facet không đổi):

- Ẩn pill bật/tắt **khi đang tắt và facet count == 0** — bấm vào cũng không lọc
  ra bài nào, nên pill không có gì để làm.
- **Không bao giờ ẩn pill đang bật**, kể cả khi count của nó về 0 do các bộ lọc
  khác: người học phải luôn tắt được bộ lọc đang áp (và dòng nhắc ADR 0086/0089
  cùng nút "Xem tất cả" vẫn là đường thoát dự phòng).
- Nhóm nguồn (radio Tất cả / Ghi âm / Đang học dở) và nhóm vault **không đổi**:
  luôn hiện đủ, kể cả lựa chọn 0 bài — đó là các lựa chọn thay thế lẫn nhau của
  một nhóm, không phải công tắc cộng thêm.
- Nếu cả ba pill bật/tắt đều ẩn, hàng pill phụ cũng ẩn hoàn toàn (không để lại
  một group rỗng).

Hệ quả chấp nhận được: một pill ẩn sẽ tự xuất hiện lại ngay khi bộ lọc khác
thay đổi làm count của nó > 0 (facet count loại trừ chính pill đó theo ADR
0054, nên việc ẩn không làm count tự sụp). Người chưa từng có bài hoàn thành sẽ
không thấy pill "Đã hoàn thành" cho tới khi có bài đầu tiên hoàn thành — đúng
ý đồ gọn hàng lọc cho thư viện nhỏ.

## Phạm vi

Chỉ điều kiện render trong `src/app/my-lessons/page.tsx` (+ test e2e facet).
Không đổi cách đếm, không đổi hành vi lọc, không đổi prefs đã lưu (pill đang
bật được nhớ qua ADR 0083 vẫn hiện và tắt được như cũ).

# 0066 — Giới hạn render lịch sử chấm Lịch ôn; không cắt dữ liệu lưu

Tab "Đã học" (`src/app/schedule/page.tsx`) trước đây render toàn bộ
`history.map` không giới hạn: người dùng lâu năm nhiều nghìn lượt chấm phải
dựng nghìn thẻ mỗi lần mở trang. Nay chỉ render 50 mục gần nhất đầu tiên
(theo thứ tự sẵn có của `gradeHistory`: mới → cũ) và nút "Xem thêm ({remaining}
lượt nữa)" (class `lib-show-more`, `min-height: var(--kt-touch-primary)` = 52px
qua design token) cho hiện thêm từng đợt 50. Tiêu đề hôm nay và đếm Ổn/Chưa ổn
vẫn tính trên toàn bộ lịch sử — chỉ giới hạn render, không đổi số liệu.

Chi phí `gradeHistory` (`src/lib/review-schedule.ts`): gom mọi grade rồi sắp
xếp giảm dần theo thời gian, O(G log G) với G tổng số lượt chấm. Với vài nghìn
lượt đây là vài mili-giây trên máy người dùng — rẻ, giữ nguyên; nút cổ chai là
DOM render chứ không phải sắp xếp, nên không tối ưu sớm ở tầng dữ liệu.

Không cắt dữ liệu lưu lần này: mỗi `grade` còn nuôi chấm câu chi tiết (các chấm
lượt luyện trong thẻ mở), bậc thang ôn về sau và đồng bộ. Cắt ở tầng lưu là thay
đổi dữ liệu/migration rủi ro cao với lợi ích chưa đo được khi nút cổ chai là
render. Nếu sau này lưu trữ phình tới mức ghi/đọc IndexedDB chậm đo được, việc
nén/cắt có chốt riêng (ADR mới) kèm migration hai chiều — đợt này ghi nhận nợ
đó thay vì tự cắt.

Kiểm chứng: Playwright `e2e/lich-on.spec.ts` bài "history renders only the
first batch…" seeded 120 lượt, đo số mục hiển thị 50 → 100 → 120 và nút hết sau
đợt cuối.

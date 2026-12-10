# 0068 — Giới hạn render danh sách sắp tới Lịch ôn; không đổi thứ tự/dữ liệu

Tab "Sắp tới" (`src/app/schedule/page.tsx`) trước đây render toàn bộ câu theo
nhóm Cần ôn ngay/Hôm nay/Ngày mai/Sắp tới trong một lần: người dùng lâu năm vài
nghìn câu phải dựng toàn bộ DOM mỗi lần mở trang (tiếp nối ADR 0066, vốn chỉ
cắt render cho lịch sử chấm). Nay — cùng mẫu ADR 0066 — chỉ render 50 mục đầu
tiên theo thứ tự sẵn có trên toàn bộ nhóm, nút "Xem thêm ({remaining} câu nữa)"
(class `lib-show-more`, `min-height: var(--kt-touch-primary)` qua design token,
≥48px) cho hiện thêm từng đợt 50. Số đếm trên tiêu đề nhóm vẫn là tổng thật của
nhóm; lọc theo ngày ở dải tuần áp dụng trước khi cắt render và đổi ngày thì mở
lại từ đợt đầu. Hero hôm nay/badge không đổi. Chỉ giới hạn render: không cắt
dữ liệu lưu, không đổi thứ tự hay dữ liệu.

Kiểm chứng: Playwright `e2e/lich-on.spec.ts` bài "upcoming renders only the
first batch…" seeded 120 câu sắp tới, đo số mục hiển thị 50 → 100 → 120 và nút
hết sau đợt cuối, kèm chiều cao nút ≥48px.

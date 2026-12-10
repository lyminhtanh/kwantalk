# ADR 0082: Redesign README phản ánh tính năng thật

Trạng thái: Accepted (2026-12-10)

## Bối cảnh

README cũ (42 dòng) mô tả bản khởi đầu: giọng đọc trình duyệt, chưa có Supabase/R2,
hướng dẫn Docker/Tailscale đã lỗi thời. Sau hơn 120 PR, app đã có luyện câu khó,
lịch ôn giãn cách, thêm bài bằng SRT/VTT và micro, giọng đám mây, đồng bộ Drive,
feed cộng đồng, Pomodoro và popup thay đổi gần nhất — README không còn khớp.

## Quyết định

1. Viết lại README bằng tiếng Việt (thuật ngữ kỹ thuật để nguyên tiếng Anh),
   cấu trúc: giới thiệu ngắn → tính năng theo nhóm dạng bảng → cách dùng nhanh
   5 bước → chạy cục bộ bằng lệnh thật trong `package.json` → triển khai
   (Pages + Vercel + job test bắt buộc) → cấu trúc thư mục → riêng tư/offline.
2. Mọi khẳng định tính năng phải kiểm chứng trên code `origin/main` tại thời điểm
   viết (thang ôn lấy từ `REVIEW_INTERVALS_MS` trong `src/lib/review.ts`; phiên
   câu khó tối đa 10 câu theo `settings.reviewSub`); không chắc thì bỏ, không suy đoán.
3. Giữ dưới ~250 dòng; không sửa code app, chỉ README và ADR này.

## Hệ quả

README là điểm vào đúng cho người mới và agent về sau. Khi tính năng đổi, cần rà
lại bảng tính năng — đặc biệt các mốc dễ trôi: thang lịch ôn, số câu mỗi phiên
ôn, và danh sách job CI.

Lưu ý: nếu PR đang mở khác cũng lấy số 0082, renumber ADR này khi merge.

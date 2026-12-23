# 0185 — Settings redesign theo mockup Quiet Editorial

Trang Cài đặt (`/settings`) hiện là trang dài: tìm kiếm + mục lục (TOC) ở trên, 4 cấp (learning, appearance, data, danger) + phần Cloudflare riêng, mỗi thiết lập là một hàng (`setting-row`) với biểu tượng + nhãn + mô tả + điều khiển, lưu tự động mỗi thay đổi.

Mockup Quiet Editorial trình bày lại thành lưới thẻ (`settings-grid`, 2 cột trên desktop, 1 cột trên mobile), mỗi phần một thẻ `.card` có tiêu đề `h2`:

1. Giao diện — chế độ (`<select>`)
2. Đồng bộ thư mục — "Thư mục máy" + dấu hiệu đồng bộ + nút "Đồng bộ ngay"
3. Pomodoro — chip (25/5, 50/10 phút)
4. Quản lý audio offline — bộ nhớ đệm giọng đọc + số câu + nút "Xóa bộ nhớ đệm" (màu hư)
5. Giọng đọc mặc định — trạng thái giọng Anh/Nhật + nút "Chọn giọng" mở panel
6. Trợ lý AI — trạng thái kết nối + nút kết nối/ngắt

Dưới cùng: nút "Đặt lại" + nút "Lưu cài đặt" (màu chính).

## Quyết định

- Bố cục: lưới thẻ `settings-grid`, mỗi phần một thẻ `.card`, 2 cột ở ≥700px, 1 cột dưới. Giữ tìm kiếm + mục lục làm chrome ngoài lưới (không xóa ADR 0174/0182).
- Lưu: giữ tự động lưu mỗi thay đổi (thông báo ngay), thêm nút "Đặt lại cài đặt mặc định" ở cuối phần dữ liệu.
- Giọng đọc: thẻ trạng thái giọng (Anh · … / Nhật · …) + nút "Chọn giọng" mở panel chọn giọng (giữ select nội bộ panel).
- Pomodoro: chip 25/5 và 50/10 phút thay cho nút bật/tắt (giữ `writePomodoroEnabled`).
- Đồng bộ: giữ nhiều backend (Cloudflare/Drive/Thư mục máy), hiển thị đơn giản hóa theo mockup (dấu hiệu đồng bộ + nút đồng bộ ngay cho backend đang chọn).
- Chế độ: `<select>` dropdown thay cho radio phân đoạn (giữ `--kt` token cho kích thước).
- Trợ lý AI: tách thành phần riêng trên cùng của lưới, hiển thị trạng thái "Đã kết nối"/"Chưa kết nối" + nút kết nối/ngắt mẫu.
- Tất cả kích thước/màu qua brand token (`--kt-*`), không hardcode px/hex (pref.design_tokens).

## Xác minh

- Unit test cho visibility registry không đổi (ADR 0182).
- E2e settings-gating/settings-responsive giữ kỳ vọng kết quả.
- Kiểm tra màn hình: desktop, mobile, tablet; mục vẫn mở được qua `#settings-…`.

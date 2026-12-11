# ADR 0129 — Nhóm nhãn rõ ràng cho panel Cài đặt phát; bỏ nút tốc độ trùng; hẹn giờ xuống dòng 3+2; toast hoãn khi stage mở

Panel "Cài đặt phát" trên màn phát (stage, dừng phát) gom 4 cụm rời rạc không nhãn nhóm nhìn thấy được: thứ tự luyện, khoảng nghỉ, hẹn giờ tắt, hiện chữ — và lặp lại nút tốc độ đã có sẵn dạng chip trên transport ngay phía trên. Người dùng mobile phải tự đoán cụm nào là gì, chip hẹn giờ 5 nút xuống dòng lệch ở 360px (nhãn 🌙 inline đẩy nút đầu sang giữa hàng), và toast lỗi (z-index 60, cùng stage) vẽ đè lên panel.

Quyết định:

1. Mỗi cụm có tiêu đề nhìn thấy được (`.player-settings-title`, token `--kt-font-body`/`--muted`): "Thứ tự luyện", "Khoảng nói", "Hẹn giờ tắt" (kèm icon trăng), "Hiển thị". Nội dung từng cụm giữ nguyên cơ chế (SegmentedRadio thứ tự/hẹn giờ, stepper khoảng nghỉ, toggle Hiện chữ).
2. "Khoảng nói" hiện ước tính giây theo câu đang chọn: nhãn mức + `~{n} giây` (`player.pauseEstimate`, vi+en), n = `pauseMs(pair.english, pauseScale)/1000` làm tròn — cùng công thức tạo khoảng nghỉ thật (`src/lib/lessons.ts:246`), không bịa số. Vd câu mẫu "I would like a cup of coffee." ở mức Vừa hiện "Vừa · ~6 giây".
3. Bỏ nút tốc độ trong panel; chip tốc độ trên transport (ADR 0051/0052, `stage-rate`) là đường đổi tốc độ duy nhất trên stage.
4. Toast (`notice`): khi stage mở (`sheetOpen`) không render toast và không khởi động đồng hồ xoá 6 giây trong providers — toast xuất hiện tươi khi đóng stage thay vì hết hạn vô hình sau stage. Ít xâm lấn nhất: chỉ thêm guard `sheetOpen` vào effect sẵn có + điều kiện render sẵn có trong AppChrome; z-index giữ nguyên.
5. Hàng chip hẹn giờ trong panel ở ≤520px: mỗi chip `flex: 1 1 27%` → 3 chip hàng đầu, 2 chip hàng sau (`.sleep-segmented`), bỏ nhãn 🌙 inline từng chiếm chỗ đầu hàng.

Bằng chứng: screenshot Playwright production 390x844 + 360x740 trước/sau (panel mở) — hàng hẹn giờ 360px trước lệch giữa hàng, sau đúng 3+2; nhãn nhóm và số giây hiện ngay. E2E `player-mini` cập nhật kỳ vọng nút Tốc độ trong dialog = 1 (chỉ chip transport).

Không đổi: cơ chế phát, stepper −/+ , preset hẹn giờ, thứ tự luyện, tốc độ 0.75/1/1.25.

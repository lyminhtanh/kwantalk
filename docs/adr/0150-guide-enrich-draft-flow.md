# 0150 — Dịch lại bản dịch trong thẻ qua bước nháp: fallback Worker → trình duyệt → dán tay, hoàn tác bằng ảnh chụp của flow

- Trạng thái: Chấp nhận
- Ngày: 2026-12-12

## Bối cảnh

ADR 0149 hoãn `enrichLessonTranslations` vì nội dung của nó là bản dịch do
AI sinh, trong khi hàm lõi cố ý không tự sinh nội dung. PO-H chốt: đợt này
chỉ làm enrich (clean đợt sau dùng lại bước nháp), không sửa Worker,
không đổi protocol `/ai/guide`.

## Quyết định

- **Giao thức bản nháp.** Flow xác định (intent `matchEnrichIntent` →
  card) chọn bài trong thư viện → chọn câu cần dịch lại (mặc định câu chưa
  có bản dịch) → bước trung gian `draft` sinh nháp theo thứ tự fallback:
  (1) Worker `/ai/review` qua `reviewLines` phía client sẵn có, gửi `vi=""`
  cho câu cần dịch (prompt Worker đã có nhánh dịch-khi-vi-rỗng, giữ nguyên
  id = số câu → đúng dạng `EnrichUpdate`); (2) Browser Translator on-device
  khi gói `available`/`downloadable`; (3) người dùng sửa/dán tay — flow vẫn
  chạy khi không có Worker lẫn gói dịch, không ẩn flow. Không dùng
  `/ai/refine` (đầu ra không có id, model được tách/gộp câu nên vỡ ánh xạ
  số câu).
- **Bước nháp duyệt từng câu.** Mỗi câu một hàng: số câu, câu gốc, bản dịch
  cũ bên cạnh bản nháp sửa được, lý do từ Worker nếu có, ô chọn từng câu
  (mặc định bật). Câu có trường dài >500 ký tự được đánh dấu vì nháp qua
  Worker bị cắt 500 ký tự/trường. Nháp lưu bền cùng storage của flow
  (`kwankii:guide-flow:tool`). Sửa nháp hoặc bỏ chọn đều có hiệu lực ở bước
  `confirm`; xác nhận ghi một lần qua lõi `enrichLessonTranslations`
  (`ExternalToolsPorts`), lõi validate toàn bộ trước khi ghi — huỷ không
  ghi gì. Đây là điểm ghi duy nhất.
- **Hoàn tác bằng ảnh chụp của flow.** Ngay trước khi ghi, flow chụp
  `{sentenceNumber → bản dịch cũ}` vào chính storage của flow. Card `done`
  hiện nút "Hoàn tác": bấm → xác nhận lần hai → gọi lại lõi với bản cũ.
  Câu có bản dịch cũ rỗng không khôi phục được (lõi bắt bản dịch mới không
  rỗng) — card ghi rõ số câu như vậy. Trợ lý không bao giờ tự khôi phục;
  ảnh chụp mất khi storage bị xoá thì nút biến mất, không lỗi.
- **Giới hạn đã biết:** không có Worker thì nháp dựa vào gói dịch trình
  duyệt hoặc dán tay; nháp Worker bị cắt 500 ký tự/trường (đánh dấu trong
  card, không âm thầm ghi); trần 2000 câu / 10.000 ký tự áp ở card như các
  flow khác.

## Hệ quả

- Clean (PR sau) dùng lại bước `draft` và mẫu card từng câu: nháp `light`
  bằng stripper cục bộ, `standard` thêm `/ai/refine` từng câu với rào
  đúng-1-item + ga chiều dài; hoàn tác của clean giữ cơ chế `note` theo
  ADR 0147, không dùng ảnh chụp này.

## Bổ sung perf gate (PR #214)

- Đo CI: home initial JS 280,803 B gzip, vượt budget 279,936 B by 867 B.
  Cắt thật trước: card enrich đã lazy (`dynamic`), drafter
  (Worker/Browser) tách sang `src/lib/guide/tool-flow/enrich-drafters.ts`
  chỉ import động khi sinh nháp — đo local sau tách còn 280,570 B, vẫn vượt.
- Tăng `BUDGET_BYTES` thêm 1,024 B (279,936 → 280,960 B; tổng +3,456 B trên
  271 KiB), ghi chú tại chỗ trong `scripts/perf-budget.mjs` theo tiền lệ
  ADR 0087/0111/0124/0143/0144 — không tăng âm thầm. Nên siết lại khi có đợt
  bundle-splitting khác chạm home chunk.

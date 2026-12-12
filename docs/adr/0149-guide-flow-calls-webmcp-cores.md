# 0149 — Trợ lý hướng dẫn gọi hai hàm lõi tạo bài / tách câu bằng flow xác định: xác nhận trong thẻ, chạy offline

- Trạng thái: Chấp nhận
- Ngày: 2026-12-12

## Bối cảnh

Các hàm lõi thuần ở `src/lib/external-tools.ts` (`createLessonFromPairs`,
`resegmentLessonSentences`, `enrichLessonTranslations`,
`cleanLessonRepetitions`, ADR 0137/0145/0146/0147) đã được adapter WebMCP
dùng (ADR 0148). Câu hỏi: trợ lý hướng dẫn trong app có gọi chúng được
không, và gọi bằng cách nào mà không phá mô hình hiện có — Worker
`/ai/guide` của từng người học chỉ trả lời từ passages trích dẫn, bản
Worker cũ phải tiếp tục chạy, và mọi thao tác ghi hiện có chỉ xảy ra khi
người dùng bấm nút trên thẻ.

## Quyết định

- **Flow xác định kiểu state-machine, không mở rộng protocol `/ai/guide`.**
  Người dùng nói ý định → intent từ khoá/tokenize trong
  `src/lib/guide/flow/intents.ts` (`matchCreateLessonIntent`,
  `matchResegmentIntent`) mở flow → thẻ thu thập (`collect`) → bước tóm
  tắt (`confirm`) → nút xác nhận mới ghi → `done`/`failed`. Mẫu theo
  drive/community flow hiện có (`src/lib/guide/drive/drive-flow.ts`),
  services injected, chạy theo sự kiện nút bấm. Không thêm field nào vào
  request `/ai/guide`, không sửa Worker, model không tự quyết ghi dữ liệu.
- **Điểm xác nhận duy nhất nằm trong chính thẻ flow** (bước `confirm` với
  nút "Xác nhận ghi" + tóm tắt tên bài/số câu; resegment ghi rõ "bản cũ
  được giữ làm backup một mức"). Không gọi qua `buildWebMcpTools` của
  adapter WebMCP (mỗi `execute` lại gọi `confirm` → xác nhận đôi) và không
  dùng cả modal `WebmcpConfirmDialog` lẫn nút trên thẻ. Huỷ/Để sau/gõ
  "hủy" → không ghi gì; lỗi lõi → `failed` với thông báo của lõi, nút Thử
  lại chỉ chạy lại bước ghi trên dữ liệu đã thu thập.
- **Hai tool trong phạm vi đợt đầu** (PO-G6): `createLessonFromPairs`
  (dán văn bản trong thẻ, mỗi dòng một câu theo định dạng sẵn có
  `Câu gốc | Bản dịch` của `parseLines`, tiêu đề tuỳ chọn — để trống lõi
  tự suy từ câu đầu) và `resegmentLessonSentences` (chọn bài trong thư
  viện qua thẻ, các câu hiện tại được điền sẵn để sửa/dán tập câu mới
  theo thứ tự, `preserveOriginalBackup` mặc định true). Cả hai gọi thẳng
  hàm lõi qua `ExternalToolsPorts` lấy từ store của app (`guide-chat.tsx`
  truyền ports) — không qua `document.modelContext`, không qua Worker,
  văn bản dán không gửi ra Worker. Trần kích thước tôn trọng lõi hiện có:
  tối đa 2000 câu, mỗi câu/bản dịch tối đa 10.000 ký tự, kiểm tra ở thẻ
  trước bước xác nhận; lỗi validate hiện trong thẻ, không ghi một phần.
- **Offline hoàn toàn**: flow không phụ thuộc `aiGuideAvailable()`/Worker
  AI; câu hỏi tự do không khớp intent vẫn đi đường cũ (guide pages/model
  nếu có). Trạng thái flow lưu bền bằng storage key riêng
  (`kwankii:guide-flow:tool`, theo mẫu drive) để đóng/mở lại chat không
  mất bước dở dang; một bước `working` còn tồn khi tải lại trở thành
  `failed`.
- **Kết quả và hoàn tác**: ghi một tin nhắn trợ lý trong luồng chat + thẻ
  bước `done` với nút "Mở bài" (không tự điều hướng). Riêng resegment có
  nút "Hoàn tác": chỉ khi người dùng bấm và xác nhận lần hai ở thẻ mới
  gọi `restoreLessonBackup` sẵn có; trợ lý không tự restore. Huỷ hoàn tác
  giữ nguyên bản mới.
- **Để đợt sau (ngoài phạm vi PR này)**: `enrichLessonTranslations` và
  `cleanLessonRepetitions` — nội dung của chúng là bản do AI sinh (dịch
  lại, dọn lặp), trong khi lõi cố ý không tự sinh nội dung ("AI
  normalisation happens outside"). Bắt người dùng dán tay từng bản dịch
  làm sai ý nghĩa tool; đợt sau thiết kế riêng đường nháp do Worker sinh
  (ví dụ `/ai/review`, `/ai/refine`) đưa vào thẻ cho người dùng duyệt
  trước khi xác nhận. Clean/enrich cũng không hứa hoàn tác toàn bài
  (gốc của clean nằm trong `note` từng câu; enrich không giữ backup).

## Hệ quả

- Thêm intent mới phải giữ chặt để câu tự do không liên quan không mở
  flow; thêm tool tiếp theo là thêm mode/event trong cùng state-machine,
  không đổi protocol.
- Thẻ chỉ mở một flow tại một thời điểm như các flow guide khác; lệnh
  toàn cục "hủy"/"quay lại" áp dụng cho flow này như các flow hiện có.

# 0146 — Enrich dịch bài từ nguồn ngoài: định danh câu theo số thứ tự, field `note`, không ghi một phần

- Trạng thái: Chấp nhận
- Ngày: 2026-12-12

## Bối cảnh

PO-W2 (đợt 3 WebMCP): AI ngoài dịch lại từng câu của một bài sẵn có và gửi
các bản dịch theo số thứ tự câu. Câu cũ trong store có thể chưa có `note`
(field mới của đợt này, đợt clean ở đợt 4 sẽ dùng lại để giữ text gốc).

## Quyết định

- **Hàm lõi `enrichLessonTranslations(ports, input)`** trong
  `src/lib/external-tools.ts` (cùng module/pattern ports injected của đợt 1-2):
  input `{ lessonId, translationLang?, updates[] { sentenceNumber, translation, note? } }`.
  `sentenceNumber` là số thứ tự câu **1-based** ở biên ngoài; hàm lõi map nó
  sang `pair.id` ngay trong lõi (id là khóa thật để ghi) — caller không cần
  và không được đưa id. `translation` bắt buộc, không rỗng sau trim, tối đa
  10000 ký tự (giới hạn validator hiện có của đợt 2); `note` tùy chọn, tối đa
  240 ký tự (`MAX_NOTE_CHARS` trong `src/lib/lessons.ts`). Đầu ra
  `{ ok:true, lessonId, sentenceCount }` với `sentenceCount` là **tổng số câu
  của bài** (không phải số câu được cập nhật), hoặc `{ ok:false, error }`.
- **`translationLang` chỉ là tham số gợi ý** cho AI gọi (dịch sang ngôn ngữ
  nào), không lưu vào store. Tương tự, `styleHint` bị **bỏ khỏi schema lưu**:
  nó chỉ là gợi ý văn phong cho AI gọi, được nêu trong comment của hàm lõi
  và sẽ nằm trong description của tool ở đợt adapter WebMCP (đợt 5), không
  bao giờ ghi vào dữ liệu bài.
- **Validate toàn bộ trước khi ghi, không ghi một phần**: bài không tồn tại,
  `sentenceNumber` ngoài phạm vi/trùng/không nguyên, `translation` rỗng hoặc
  quá dài, `note` sai kiểu/quá 240 ký tự đều trả lỗi trước mọi ghi — một
  update lỗi thì cả đợt không ghi gì.
- **Chỉ thay đúng phần được nêu**: câu được cập nhật chỉ đổi `vietnamese`
  (và `note` nếu có trong update); `id`, `english`, `clip`, `stats` và mọi
  field tiến trình khác giữ nguyên — dịch lại không làm mất clip đã ghi
  hay tiến độ luyện tập. Câu không có trong updates giữ nguyên hoàn toàn,
  kể cả `note` cũ của nó.
- **Field `note` trên `SentencePair`**: validator `isPair` nới   tương ứng —
  vắng mặt (bài cũ) hợp lệ, chuỗi ≤240 ký tự hợp lệ, sai kiểu/quá dài bị
  loại (các field lạ khác trên câu không bị kiểm tra thêm, giữ nguyên hành
  vi validator của pair như trước đợt này; chỉ `origin` ở tầng bài đóng
  kín key như ADR 0137). Không có migrate: bài cũ load bình thường, `note` xuất hiện khi
  enrich/clean đầu tiên ghi vào câu đó.
- Không thuộc đợt: clean repetitions (đợt 4, dùng lại `note`), adapter
  WebMCP (đợt 5), guide passages (đợt 6).

## Kiểm chứng

Test unit với fake ports trong `src/lib/external-tools.test.mjs`: cập nhật
đúng câu giữ nguyên id/clip/stats/text, `note` lưu đúng (và giữ note cũ ở
câu không cập nhật), một update lỗi không ghi một phần, validator nhận
`note` đúng kiểu/chưa có note và loại note sai kiểu/quá dài.

# 0147 — Dọn lặp từ/giọng nói từ nguồn ngoài vào `note` có sẵn: lõi chỉ ghi đề xuất của AI, không tự dọn

- Trạng thái: Chấp nhận
- Ngày: 2026-12-12

## Bối cảnh

PO-W4 (đợt 4 WebMCP): AI ngoài (`clean_repetitions_and_speech`) đề xuất bản
đã dọn filler/lặp từ/stutter cho từng câu của một bài sẵn có. Đợt 3 (ADR
0146) đã thêm field `note` trên `SentencePair` (tối đa `MAX_NOTE_CHARS` =
240 ký tự) — đợt này dùng lại field đó để giữ text gốc, không thêm field mới.

## Quyết định

- **Hàm lõi `cleanLessonRepetitions(ports, input)`** trong
  `src/lib/external-tools.ts` (cùng module/pattern ports injected của đợt
  1–3): input `{ lessonId, aggressiveness?: 'light'|'standard' (mặc định
  'standard'), keepRawTextInNote?: boolean (mặc định true),
  cleanedSentences[] { sentenceNumber (1-based), cleanedText (bắt buộc),
  translation?, removedPatterns? } }`. Đầu ra
  `{ ok:true, lessonId, sentenceCount }` với `sentenceCount` là tổng số câu
  của bài (nhất quán với đợt 3), hoặc `{ ok:false, error }`.
- **`aggressiveness` chỉ là tham số truyền qua** cho lớp adapter AI sau này:
  hàm lõi **không** tự chạy model và **không** tự dọn chữ bằng regex — nó chỉ
  ghi kết quả AI đã đề xuất, kể cả khi đề xuất vẫn còn filler (đúng nguyên
  tắc PO xuyên suốt đợt 1–3). Khác PO-W4 nháp gốc ("lõi map xuống
  `stripFillersAndStutters`"): quyết đợt này theo brief triển khai là không
  map — `stripFillersAndStutters` (`src/lib/refine-core.ts`) chỉ được dùng
  làm **mốc so chiều dài** trong kiểm tra thô dưới đây, không phải để sinh
  text dọn.
- **Kiểm tra thô trước ghi** (không chế thuật toán dọn mới): `cleanedText`
  sau trim không rỗng, tối đa 10000 ký tự (giới hạn validator hiện có của
  đợt 2), không dài hơn text gốc theo ngưỡng `1.5 × độ dài gốc + 20` ký tự,
  và không ngắn hơn `0.5 × độ dài stripFillersAndStutters(gốc)` — tức không
  bỏ mất nội dung vượt xa mức một lần dọn filler hợp lý sẽ loại. `translation`
  nếu có phải là chuỗi ≤10000 ký tự; `removedPatterns` nếu có phải là danh
  sách chuỗi; `aggressiveness`/`keepRawTextInNote` sai kiểu đều bị loại.
  Bài không tồn tại, `sentenceNumber` ngoài phạm vi/trùng/không nguyên cũng
  bị loại — **toàn bộ validate trước ghi, một câu lỗi thì không ghi một
  phần**.
- **Chỉ thay đúng phần được nêu**: câu được đề xuất chỉ đổi `english` (và
  `vietnamese` nếu có `translation`); `id`, `clip`, `stats` và mọi field
  khác giữ nguyên. Câu không có trong `cleanedSentences` giữ nguyên hoàn
  toàn.
- **Giữ text gốc trong `note`**: khi `keepRawTextInNote=true` **và** text
  thật sự thay đổi (`cleanedText` khác `english` gốc sau trim), `note` của
  câu trở thành `Raw: <text gốc>`, kèm `| removed: <các pattern>` **chỉ khi
  toàn bộ vừa trong 240 ký tự** — không vừa thì bỏ pattern (không cắt nửa
  danh sách, không thêm field mới). Text gốc tự nó dài hơn giới hạn thì bị
  **cắt theo 240 ký tự** (`MAX_NOTE_CHARS` hiện có): cắt đuôi, không nới
  giới hạn — giữ giới hạn làm một trần dữ liệu bền của field `note` từ ADR
  0146; hệ quả là câu gốc rất dài chỉ còn phần đầu trong note, và đường
  quay lại cả bài vẫn là `backupPairs` của đợt 2 (resegment), không phải
  note này. `note` cũ của câu chỉ được giữ thêm khi ghép cùng vừa giới
  hạn; ngược lại note mới (chứa Raw) thắng. Khi `keepRawTextInNote=false`
  hoặc text không đổi, `note` cũ giữ nguyên (nếu có).
- Không thuộc đợt: adapter WebMCP đăng ký tool (đợt 5, nơi
  `aggressiveness` mới có tác dụng truyền cho AI), guide passages (đợt 6).

## Kiểm chứng

Test unit với fake ports trong `src/lib/external-tools.test.mjs`: dọn đúng
câu đề xuất + note giữ gốc kèm pattern, `light`/`standard` chỉ là tham số
truyền qua (đề xuất còn filler vẫn được ghi nguyên văn, không tự dọn),
`keepRawTextInNote=false` không ghi note, note cắt ở 240 và bỏ pattern
không vừa, lỗi (kể cả nhảy độ dài bất thường hai chiều và một câu tốt + một
câu lỗi) không ghi một phần, câu không đề xuất giữ nguyên.

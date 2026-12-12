# 0145 — Resegment bài từ nguồn ngoài: ghi đè toàn bộ có backup một mức, giữ clip/stats theo nguồn khi map được

- Trạng thái: Chấp nhận
- Ngày: 2026-12-12

## Bối cảnh

PO-W3 (đợt 2 WebMCP): AI ngoài đã tách/gộp lại câu của một bài và gửi danh
sách câu **mới hoàn chỉnh** kèm map `fromSentenceNumbers` để giữ clip/stats
theo nguồn khi có thể. `speaker` bị PARKED vì `SentencePair` không có khái
niệm speaker. Backup là dữ liệu lưu bền trong store (không phải snapshot
preview như `rawSnapshot` ở import page).

## Quyết định

- **Hàm lõi `resegmentLessonSentences(ports, input)`** trong
  `src/lib/external-tools.ts` (cùng module/pattern ports injected của đợt 1):
  input `{ lessonId, sentences[] { text (bắt buộc, không rỗng), translation?,
  startSec?, endSec?, fromSentenceNumbers? }, preserveOriginalBackup? }`.
  `startSec`/`endSec` là **giây** ở biên ngoài, đổi sang clip ms trong lõi
  (`Math.round(sec*1000)`); chỉ một đầu được cho thì đầu còn lại lấy từ clip
  nguồn đã map, thiếu cả hai thì lỗi. `fromSentenceNumbers` là số câu nguồn
  1-based. Đầu ra `{ ok:true, lessonId, sentenceCount }` hoặc `{ ok:false, error }`.
- **Validate toàn bộ trước khi ghi, không ghi một phần**: bài không tồn tại,
  câu rỗng, số câu/độ dài vượt giới hạn hợp lý (tối đa 2000 câu mới, text và
  translation tối đa 10000 ký tự), `fromSentenceNumbers` ngoài phạm vi/trùng,
  clip giây sai đều trả lỗi trước mọi ghi. Sau ghi: `currentIndex` kẹp trong
  phạm vi mới, `completed=false`.
- **Backup một mức**: `preserveOriginalBackup` mặc định `true` — trước khi ghi
  đè, lưu `backupPairs` = pairs hiện tại + `backupAt` vào field mới trên
  `Lesson`, **ghi đè backup cũ mỗi lần resegment**. Validator `isLesson` nới
  tương ứng: vắng mặt (bài cũ) hợp lệ; `backupPairs` sai kiểu (phần tử không
  qua `isPair`) hoặc `backupAt` không phải chuỗi ngày hợp lệ bị loại.
  Hệ quả đã chốt: resegment lần 2 **không** restore được bản trước lần 1 nếu
  chưa restore ở giữa — backup lúc đó là bản ngay trước lần 2. (Điều này khác
  tiêu chí chữ trong bản nháp PO-W3; hành vi một mức ghi đè là quyết định đợt 2.)
- **Giữ clip/stats khi map**: câu mới map từ chuỗi nguồn **liên tục** (các số
  kề nhau theo thứ tự tăng dần) mà mọi nguồn đều có clip → clip mới bao phủ
  từ `startMs` của nguồn đầu đến `endMs` của nguồn cuối; map 1-1 là trường
  hợp riêng. Nguồn không liên tục hoặc thiếu clip → không giữ clip (trừ khi
  cho `startSec`/`endSec` tường minh). `stats` lấy theo câu nguồn **đầu tiên**
  trong danh sách map; các field tiến trình khác (`attempts`, `grades`,
  `review`) và `difficult` không mang sang — câu mới là câu mới.
- **Đường quay lại `restoreLessonBackup(ports, lessonId)`**: hoán đổi `pairs`
  hiện tại với `backupPairs` (backup thành bản hiện tại để restore lần nữa
  quay lại), `backupAt` giữ nguyên. Chưa đăng ký WebMCP cho restore ở đợt này
  (đợt 5 mới adapter); đợt này chỉ có hàm lõi + test.
- Không thuộc đợt: enrich (`note`, đợt 3), clean (đợt 4), guide passages
  (đợt 6), field speaker (PARKED).

## Kiểm chứng

Test unit với fake ports trong `src/lib/external-tools.test.mjs`: thay câu +
backup đúng, restore quay lại và đảo lại được, lần 2 ghi đè backup của lần 1,
lỗi không ghi một phần, validator nhận `backupPairs` hợp lệ và loại kiểu sai.

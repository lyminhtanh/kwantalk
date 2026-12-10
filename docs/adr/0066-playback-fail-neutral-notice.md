# 0066 — Thông báo lỗi phát lại dùng chữ trung lập, không đổ lỗi "không hỗ trợ giọng nói"

Người dùng mobile báo app hiện "Không đọc được giọng nói trên trình duyệt này."
dù trình duyệt vẫn có speechSynthesis. Đối chiếu code: câu đó bị đặt cứng trong
khối catch của `playPairs` (`src/app/providers.tsx`), phủ MỌI lỗi ném ra giữa
vòng phát — `speakWithFallback` ném khi mọi engine đều lỗi (ví dụ utterance
bị trình duyệt mobile hủy/lỗi giữa chừng), lỗi của vòng lặp tự động, sleep
timer, seek — và bỏ qua `uiLang` (giao diện EN vẫn nhận tiếng Việt). Nhánh
"không hỗ trợ" đúng nghĩa đã có riêng ở đầu `playPairs` khi thiếu hẳn
`speechSynthesis`, hiện qua khóa `notice.speechUnsupported`.

Chẩn đoán kèm theo: chunk lazy của cloud voice tải lỗi trên mạng mobile
KHÔNG ném lên catch này, vì `ensureFeatureLoaded` đã nuốt lỗi và trả null;
các thay đổi gần đây quanh vòng phát (auto-loop, sleep timer ở ranh giới câu,
seek, tốc độ) đều thoát sớm bằng `return` khi run đổi, không ném. Không tái
hiện được một đường ném cụ thể của mobile trong môi trường kiểm chứng; bằng
chứng đã thử là e2e mô phỏng utterance lỗi giữa chừng (xem dưới).

Quyết định: khối catch của `playPairs` hiện khóa i18n mới
`notice.playbackFail` (vi "Không phát được câu này. Thử bấm Nghe lại, hoặc mở
lại bài." / en "Couldn't play this sentence. Try tapping Listen again, or
reopen the lesson.") — chữ trung lập vì code không nói rõ nguyên nhân lỗi
giữa chừng. `console.error("Playback failed", error)` giữ nguyên để truy vết.
`ensureEnabledFeatures()` chuyển vào trong khối try để một lỗi khởi tạo tính
năng cũng rơi vào cùng thông báo thay vì rejection im lặng. Câu "không hỗ
trợ giọng nói" chỉ còn ở nhánh đầu. Hành vi phát đúng không đổi.

Kiểm chứng: `stubFailingSpeech(page, 2)` trong `e2e/fixtures/speech.ts` cho
utterance đầu phát bình thường, từ utterance thứ hai trở đi bắn `onerror`;
test "playback failure mid-run…" trong `e2e/player-mini.spec.ts` (mobile
viewport) khẳng định toast hiện chữ trung lập và không chứa chữ "hỗ trợ".

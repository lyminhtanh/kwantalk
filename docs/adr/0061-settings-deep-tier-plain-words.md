# 0061 — Plain words for the deep settings tiers, with the next step beside each limit

Status: accepted (2026-12-09)

Amends: ADR 0055 (settings plain words)

Context: A ~65yo end-user walk (2026-12-09) found the top settings tiers clear
but the deep ones still jargon-dense: Worker/Cloudflare/Drive names standing
alone, "bản sao lưu", unexplained 100 MB / 600 MB caps and .json/.zip file
names, shortened labels like "câu giọng đã giữ", and limit notes that state a
fact without saying what to do next. The danger button read "Xóa trên máy chủ
Worker" even on the Google Drive row.

Decision:

- Visible labels in the data/advanced/danger tiers (i18n keys `voice.*`,
  `store.*`, `cf.*`, `sync.*`, `backup.*`, `danger.*`, `settings.tierAdvanced`,
  `settings.limitsNote*`) now lead with plain Vietnamese (and plain English):
  "chỗ lưu trên mạng (Worker)", "Mã của app (app key — mã riêng của bạn, đừng
  chia sẻ)", "Sao chép lên Google Drive (chỗ lưu trên mạng của Google)",
  "Bản sao bài học của bạn để giữ riêng (sao lưu)", "câu giọng đọc đã lưu trên
  máy này", and MB glossed at first size mention ("MB là đơn vị đo dung
  lượng"). Brand names (Cloudflare, Worker, Google Drive, QR) stay — each is
  glossed in plain words at its first appearance in its section.
- File-format hints say what the file is before the extension: "tệp chữ
  (.json)" / "tệp nén (.zip)". Folder names sync/audio are no longer shown.
- Every remaining limit note now carries the next action: `limitsNote1` tells
  the learner to tap "Nghe thử" next to the voice picker above (the real
  `VoicePicker` preview button) and to pick another voice if nothing plays;
  `cf.voiceMissing` / `cf.feature*Missing` / `sync.missing` point at "Xem
  hướng dẫn cài từng bước" then "Thử kết nối". The advanced tier heading says
  learning works fine without touching it.
- `danger.deleteButton` is now the single plain "Xóa bản đã sao chép" /
  "Delete the copied version" for both the Worker and Drive rows — the row
  title above each button names where. The Pomodoro row's "chunk chỉ tải khi
  bật" becomes "chưa bật thì chưa tải phần này về máy", and the guide setup
  card's Worker field gets the same plain label as settings.
- No behaviour change: no keys renamed, no features hidden, no handlers
  touched. `sync:guide` regenerated after the copy change; Playwright
  locators in `my-lessons`, `settings-gating`, `guide-setup` specs updated to
  the new visible strings.

Old → new (Vietnamese, representative):
- "Địa chỉ Worker" → "Địa chỉ chỗ lưu trên mạng (Worker)"
- "Xóa trên máy chủ Worker" → "Xóa bản đã sao chép"
- "Xóa bản đã sao chép trên máy chủ Worker" → "Xóa bản đã sao chép trên chỗ lưu trên mạng (Worker) của bạn trên Cloudflare"
- "Google Drive" → "Sao chép lên Google Drive (chỗ lưu trên mạng của Google)"
- "Bản sao lưu của bạn" → "Bản sao bài học của bạn để giữ riêng (sao lưu)"
- "Đã lưu {count} câu · {mb} MB" → "Đã lưu {count} câu giọng đọc trên máy này để nghe lại nhanh · dung lượng {mb} MB (MB là đơn vị đo dung lượng)"
- "Cài đặt nâng cao" → "Phần cài thêm — dành cho người muốn thêm thứ khác; không bấm cũng học bình thường"
- "App chỉ đọc câu được khi máy này đã có giọng đọc sẵn." → same + "Chưa có giọng thì hãy bấm “Nghe thử” cạnh ô chọn giọng ở mục Học tập & Âm thanh phía trên…"

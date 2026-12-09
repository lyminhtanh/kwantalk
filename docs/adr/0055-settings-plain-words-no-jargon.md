# 0055 — Cài đặt: viết lại điều ghi chú còn chữ tắt bằng lời thường

## Quyết định

Rà toàn bộ chuỗi hiển thị trên trang Cài đặt (`settings.*` và các notice hiện
trên trang này: `cf.*`, `sync.*`, `backup.*`, `danger.*`, `store.*`) và viết lại
bằng lời thường tiếng Việt, mỗi ý một câu ngắn, kèm bản tiếng Anh tương ứng.
Tên riêng bắt buộc (Cloudflare, Google Drive, Worker) được giữ nhưng giải thích
ngay lần đầu dùng: Cloudflare là "chỗ lưu miễn phí trên mạng của chính bạn";
Worker là "máy chủ nhỏ" trong đó; "giọng đám mây" thành "giọng đọc trên mạng";
"đồng bộ" thành "sao chép sang máy khác / lên Google Drive"; "xuất file sao lưu"
thành "tải bản sao lưu".

## Chuỗi đã đổi (VI; EN đổi tương ứng)

- `settings.limitsNote3`: "Dịch tự động cần kết nối an toàn (HTTPS) hoặc chạy
  trên localhost." → "Nếu máy không tự dịch được, hãy tự nhập hoặc sửa câu bằng
  tay." (bỏ hẳn HTTPS/localhost, nói việc cần làm)
- `settings.limitsNote1`: "…chạy khi trình duyệt có đọc giọng nói." →
  "App chỉ đọc câu được khi máy này đã có giọng đọc sẵn."
- `settings.limitsNote2`: "…chỉ có trên một số trình duyệt." →
  "Một số máy không tự dịch được."
- `settings.reviewSub`: "Phiên ôn theo lịch cũ: …" → "Ôn tối đa 10 câu đã tới
  lúc ôn, …" (bỏ "theo lịch cũ")
- `settings.localNote1/2`: bỏ "trình duyệt"/"xuất file sao lưu" → "Bài và tiến
  độ hiện chỉ lưu trong app trên máy này." / "Hãy tải một bản sao lưu và giữ
  riêng trước khi đổi máy hoặc xóa dữ liệu trong app."
- `settings.pwaTitle`: "Cài đặt như ứng dụng (PWA)" → "Cài app lên điện thoại"
  (bỏ chữ tắt PWA; EN bỏ "(PWA)")
- `settings.tierData`: "Dữ liệu & Đồng bộ" → "Dữ liệu của bạn";
  `settings.tierAdvanced`: "Cấu hình nâng cao" → "Cài đặt nâng cao"
- `settings.dangerTitle`: "Vùng nguy hiểm" → "Phần cần cẩn thận"
- `cf.heading`: "Cloudflare của bạn" → "Phần lưu trên mạng của bạn (Cloudflare)";
  `cf.intro`: thêm câu giải thích Worker ngay trong câu đầu.
- `cf.voiceHeading/Toggle/Sub`, `cf.voiceMissing`, `cf.feature*`,
  `cf.appKey`, `cf.qrHint`, `cf.storeClipsSub`, `cf.needConnection`,
  `cf.enterFirst`, `cf.qrConfirm`: "giọng đám mây" → "giọng đọc trên mạng";
  "script cài đặt" → "bước cài đặt"; "app key" lần đầu kèm "(app key)"/giải
  thích là mã của bạn.
- `sync.heading/sub/missing/toggle/audioToggle/audioSub`: "Đồng bộ thiết bị"
  → "Sao chép bài sang máy khác"; "mã hóa" → "khóa bảo mật"; "trình duyệt là
  bản làm việc chính" → "bản chính vẫn là bản trong app trên máy này".
- `sync.driveSub/driveNotConnected/driveEnable/driveAudioSub/driveDelete*`:
  "đồng bộ … trên Drive" → "sao chép … lên Google Drive"; "panel" → "màn hình
  trợ lý"; "trần 600 MB" → "giới hạn 600 MB".
- `sync.restore/deleteRemote/deleteConfirm/deleted/deleteFail*`: "Khôi phục bản
  sao" → "Lấy bài từ bản sao cũ"; "dữ liệu đồng bộ trên Worker" → "bản đã sao
  chép trên máy chủ Worker".
- `backup.heading/import/export/withVoice/hint*/exportFail/imported*`:
  "Sao lưu" → "Bản sao lưu của bạn"; "Nhập bản sao lưu" → "Lấy bài từ bản sao
  lưu"; "Xuất bài và tiến độ" → "Tải bản sao lưu (bài và tiến độ)"; ".zip" kèm
  chú thích "(tệp nén)"; "ID" → "mã"; thông báo nhập file sai và đã nhập viết
  lại theo cùng giọng.
- `danger.clearTitle/clearDesc/deleteButton`, `store.clear*`: "bộ nhớ đệm" →
  "câu giọng đã giữ trên máy này"; "hạn mức" → việc phải làm lại khi nghe.
- `docs/guide/backup.md` (trang trợ lý dẫn tới mục này): sửa tên nút/mục theo
  chữ mới, bỏ "trình duyệt/script/tick".

## Phạm vi

Chỉ chữ hiển thị (i18n VI+EN) và locator Playwright theo chữ cũ trong
`e2e/my-lessons.spec.ts`, `e2e/settings-gating.spec.ts`, `e2e/guide-ai.spec.ts`.
Không đổi hành vi, không đổi key, không đổi định dạng tệp sao lưu. Nhãn
"Địa chỉ Worker" giữ nguyên vì `cf.intro` đã giải thích Worker ngay phía trên
và nhiều màn khác dùng cùng nhãn.

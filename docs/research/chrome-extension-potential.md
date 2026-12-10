# Tiềm năng Chrome extension cho KwanTalk

Nghiên cứu PLAN-ONLY (2026-12-10): không triển khai extension, không sửa code app.
Neo vào code thật trên `origin/main`: TTS trình duyệt `src/lib/speech/browser.ts`
(speechSynthesis + watchdog ADR 0085, PR131-134), nhập bài `src/app/import/page.tsx`
(dán SRT/VTT, file, ghi âm qua `src/lib/capture.ts` dùng `getDisplayMedia`),
playback `src/app/providers.tsx`, lưu trữ IndexedDB (`src/lib/audio-store.ts`,
DB `kwankii-audio`), ôn tập `src/lib/review.ts` (Leitner, `due` ms).

Quyết định đã chốt phải tôn trọng: **không tự fetch link YouTube để nhập phụ đề**
(ADR 0055 — chỉ dán phụ đề đã sao chép); không streak.

## 1. Kết luận khả thi

**Làm được thật và có giá trị:**

- **Side panel học ngay cạnh tab** đang xem: quyền `sidePanel`, Chrome 114+
  ([sidePanel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)).
  Panel là extension page riêng, mở bằng icon/shortcut/context menu
  (`sidePanel.open()` chỉ gọi được từ user gesture).
- **Đọc to đoạn văn bản người dùng tự chọn** bằng `speechSynthesis` trong
  offscreen document: Manifest V3 cấm service worker chạy `speechSynthesis`;
  offscreen document là đường chính thức cho các API cần DOM/window
  ([Offscreen API](https://developer.chrome.com/docs/extensions/reference/api/offscreen),
  [MV3 architecture](https://developer.chrome.com/docs/extensions/develop/concepts/architecture-overview)).
  Lệnh qua `contextMenus` với `contexts: ["selection"]`
  ([contextMenus](https://developer.chrome.com/docs/extensions/reference/api/contextMenus)).
- **Đưa câu/bài người dùng chọn vào app**: extension gửi tin nhắn tới web app
  KwanTalk qua `externally_connectable` + `runtime.sendMessage`, app nhận ở
  `runtime.onMessageExternal` rồi ghi vào IndexedDB của chính origin app
  ([runtime.onMessageExternal](https://developer.chrome.com/docs/extensions/reference/api/runtime#event-onMessageExternal),
  [externally_connectable](https://developer.chrome.com/docs/extensions/reference/manifest/externally-connectable)) —
  extension không ghi trực tiếp IndexedDB của origin khác được (IndexedDB bị
  giới hạn theo origin).
- **Phím lệnh nhanh** qua `commands`
  ([commands](https://developer.chrome.com/docs/extensions/reference/api/commands)),
  **nhắc ôn** qua `notifications` + báo thức `alarms` dựa trên `review.due`
  ([notifications](https://developer.chrome.com/docs/extensions/reference/api/notifications),
  [alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms)).

**Không làm được / không nên hứa:**

- Tự fetch phụ đề YouTube: xung đột ADR 0055 và dễ bị YouTube chặn; phải do
  chủ repo quyết lại (mục 3).
- Extension không thay thế được TTS trong app trên Android: lỗi treo
  speechSynthesis trên Chrome Android (ADR 0085) là lỗi nền tảng; offscreen
  document chạy trong Chrome desktop/mobile đều dùng cùng engine
  `window.speechSynthesis` [suy đoán: không sửa được lỗi hang của Chrome Android].
- Ghi âm tab bằng `tabCapture` cần quyền mạnh và trải nghiệm chọn nguồn phức
  tạp ([tabCapture](https://developer.chrome.com/docs/extensions/reference/api/tabCapture));
  app hiện đã có `getDisplayMedia` trong tab của chính nó.

## 2. Bảng ứng viên tính năng

| Tính năng | API Chrome | Giá trị người học (đặc biệt lớn tuổi/tay chậm) | Độ khó | Rủi ro/giới hạn MV3 + store review | Chạm code KwanTalk |
|---|---|---|---|---|---|
| Side panel luyện câu ngay cạnh tab | `sidePanel` | Không rời trang đang đọc; nút to, ít bước chuyển màn hình | Trung bình | Quyền `sidePanel` nhẹ; panel không có trên Chrome <114 | Mới hoàn toàn (extension riêng); app chỉ cần endpoint nhận bài |
| Đọc to văn bản đã chọn (context menu) | `contextMenus` + offscreen `speechSynthesis` | Chọn câu → nghe đọc, hợp người khó đọc màn hình | Thấp–Trung bình | Offscreen document sống có giới hạn; service worker không có speechSynthesis | `src/lib/speech/browser.ts` (logic voice/watchdog tái dùng ý tưởng) |
| Lưu câu đã chọn thành bài mới trong app | `runtime.sendMessage` tới origin app + `onMessageExternal` | Biến trang đang đọc thành bài học trong 1 lần chạm | Trung bình | `externally_connectable.matches` phải khai báo đúng origin; app phải mở sẵn tab để nhận tin | `src/app/providers.tsx` (nhận tin), `src/lib/audio-store.ts`/store bài học IndexedDB |
| Ghi âm từ tab đang xem | `tabCapture` + offscreen MediaRecorder | Nghe nội dung bên ngoài rồi ghi lại giọng mình luyện phát âm | Cao | Quyền nhạy cảm, store review soi kỹ; xung đột quyền với `getDisplayMedia` hiện tại (`src/lib/capture.ts`) | `src/lib/capture.ts` (tham chiếu), mới: extension page ghi âm |
| Nhắc ôn tới hạn | `alarms` + `notifications`, đọc `review.due` | Nhắc đúng lúc câu tới hạn Leitner, không cần mở app | Thấp | `alarms` tối thiểu ~30 giây/lần; thông báo cần `notifications` permission | `src/lib/review.ts` (đọc `due`), sync qua storage/app |
| Phím tắt nhanh (mở panel, đọc to vùng chọn) | `commands` | Người tay chậm dùng phím thay vì mò chuột | Thấp | Xung đột shortcut hệ thống; Chrome giới hạn phím gợi ý | Không chạm app |
| Lưu cấu hình giọng/ngôn ngữ đồng bộ | `storage.sync` | Cài giọng 1 lần dùng mọi máy | Thấp | Quota `storage.sync` nhỏ (100KB) — chỉ đủ prefs (`src/lib/speech/prefs.ts`) | `src/lib/speech/prefs.ts` |
| Popup trên icon toolbar | `action` | Xem nhanh số câu tới hạn | Thấp | Popup đóng khi click ra ngoài; không hợp phiên học dài | `src/lib/review.ts` (đếm due) |

## 3. Kiến trúc đề xuất (nếu làm) và điểm xung đột

Luồng dữ liệu: người dùng chọn văn bản/phụ đề đang hiển thị → content script
(hoặc contextMenus selection) gửi text qua service worker → offscreen document
đọc to bằng `speechSynthesis` (hoặc side panel hiển thị) → nút "Lưu vào
KwanTalk" gửi `sendMessage` tới origin KwanTalk đã khai báo trong
`externally_connectable` → web app nhận, validate, ghi IndexedDB của chính nó
(cùng store bài học hiện tại) → bài xuất hiện trong Thư viện như các bài nhập
thủ công ở `src/app/import/page.tsx`.

Bảo mật/quyền tối thiểu: chỉ xin `sidePanel`, `contextMenus`, `storage`,
`alarms`, `notifications`; host_permissions hẹp theo từng hành động (scripting
chỉ khi user chủ động bấm, không inject toàn trang mặc định); tuyệt đối không
xin `<all_urls>` nếu không cần — store review và người dùng đều soi quyền rộng.

Điểm xung đột quyết định đã chốt cần chủ repo quyết lại:

1. **YouTube import**: lấy phụ đề đang hiển thị trên trang YouTube bằng content
   script là "người dùng chủ động chọn", khác với fetch link ở máy chủ — nhưng
   vẫn chạm tinh thần ADR 0055. Cần chủ repo phán quyết rõ trước khi làm.
2. **Streak**: nhắc ôn bằng notification không được biến thành streak/áp lực
   chuỗi ngày (đã chốt không streak) — thông báo chỉ báo "đến hạn ôn", không đếm ngày liên tục.

## 4. Plan theo giai đoạn (chưa triển khai)

- **Giai đoạn 0 — Spike kiểm chứng (1–2 ngày)**: offscreen document đọc
  `speechSynthesis` ổn định khi thu nhỏ cửa sổ/đổi tab; side panel mở được bằng
  icon + shortcut. Tiêu chí xong: đọc to 20 câu liên tiếp không treo, có ghi
  nhận hành vi trên Chrome desktop và (nếu được) Android; quyết định giữ/bỏ.
- **Giai đoạn 1 — MVP (1 tuần)**: context menu "Đọc to" + side panel hiển thị
  câu đã chọn + gửi bài vào app qua `onMessageExternal`. Tiêu chí xong: từ
  trang web bất kỳ, lưu 1 bài vào Thư viện trong ≤3 thao tác, bài học được ngay
  trong app không sửa dữ liệu tay.
- **Giai đoạn 2 — Mở rộng**: nhắc ôn (`alarms`+`notifications` theo `due`),
  `storage.sync` cho giọng đọc, phím tắt `commands`. Tiêu chí xong: thông báo
  xuất hiện đúng phiên có câu tới hạn; tắt extension không mất dữ liệu app.

## 5. Câu hỏi grill cần chủ repo chốt trước khi impl

1. Có chấp nhận lấy phụ đề đang hiển thị trên YouTube bằng lựa chọn chủ động
   của người dùng, hay giữ nguyên tinh thần ADR 0055 (chỉ dán tay)?
2. Extension có cần chạy trên Chrome Android không, hay desktop-only lúc đầu
   (sidePanel/offscreen trên Android còn hạn chế)?
3. Nguồn bài gửi vào app có đi qua bước xem lại/chỉnh sửa trong app trước khi
   lưu, nhằm tránh rác từ chọn nhầm vùng văn bản?
4. Nhắc ôn bằng notification dùng `due` của Leitner hiện tại — tần suất tối đa
   bao nhiêu lần/ngày để không phiền người lớn tuổi?
5. Nếu extension bị store review từ chối vì quyền `scripting`/host rộng, mức
   tính năng chấp nhận cắt xuống còn những gì (chỉ contextMenus + sidePanel)?
